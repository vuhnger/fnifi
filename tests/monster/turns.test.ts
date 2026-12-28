import { describe, expect, it } from 'vitest'
import { TURNS, weaponRules } from '../../shared/game/rules.ts'
import { SHARED_NIGHT, FIGHT_NIGHT } from '../support/nights.ts'
import { tick } from '../support/bot.ts'
import { createTeam } from '../support/team.ts'
import { LOBBY } from '../support/places.ts'

const SEEDS = 6
const SECONDS = 120

function corner(size: number, night = SHARED_NIGHT) {
  const { sim } = createTeam(size, 1, night)
  const [player, friend] = sim.standing()
  player.body = { ...LOBBY }
  sim.monster.place({ ...LOBBY, x: LOBBY.x + 3 }, false)
  return { sim, player, friend }
}

describe('two hunters in one building', () => {
  it.each([1, 3])('never go for the same one of %i at once, nor right after one another', { timeout: 240_000 }, (size) => {
    const rest = TURNS.truceSeconds[size - 1]
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { sim, team } = createTeam(size, seed, SHARED_NIGHT)
      let caughtAt = -Infinity
      let count = 0
      team.play(SECONDS, () => {
        expect(sim.monster.prey === null || sim.monster.prey !== sim.surgeon.prey, `seed ${seed} at ${sim.time}`).toBe(true)
        const caught = team.events.filter(({ type }) => type === 'caught').length
        if (caught > count) {
          expect(sim.time - caughtAt, `seed ${seed} at ${sim.time}`).toBeGreaterThan(rest)
          caughtAt = sim.time
          count = caught
        }
        return false
      })
    }
  })

  it('leaves a player to whoever came first, and for a while after', () => {
    const { sim, player } = corner(2)
    sim.monster.alert(player)
    expect(sim.monster.prey).toBe(player.id)
    sim.turns.update(0.1)
    expect(sim.turns.allows('surgeon', player)).toBe(false)
    expect(sim.turns.allows('monster', player)).toBe(true)
    sim.monster.retreat()
    sim.turns.update(TURNS.restSeconds.together - 1)
    expect(sim.turns.allows('surgeon', player)).toBe(false)
    sim.turns.update(1.1)
    expect(sim.turns.allows('surgeon', player)).toBe(true)
  })

  it('leaves everybody alone after a capture, and somebody in a snare to the Surgeon', () => {
    const { sim, player, friend } = corner(2)
    friend.held = true
    expect(sim.turns.allows('monster', friend)).toBe(false)
    expect(sim.turns.allows('surgeon', friend)).toBe(true)
    sim.capture(player)
    expect(sim.turns.allows('surgeon', friend)).toBe(false)
    tick(sim, TURNS.truceSeconds[1] + 0.1, () => Object.assign(friend, { sheltered: 1 }))
    expect(sim.turns.allows('surgeon', friend)).toBe(true)
  })

  it('never lets one swing of the saw take two', () => {
    const { sim } = createTeam(2, 1, SHARED_NIGHT)
    sim.standing().forEach((player, index) => (player.body = { ...LOBBY, x: LOBBY.x + index * 0.2, z: LOBBY.z + 1 }))
    Object.assign(sim.surgeon, { body: { ...LOBBY }, yaw: 0, state: 'attack', weapon: 'saw', target: 'p0', since: weaponRules.saw.windUp, hasStruck: false })
    sim.surgeon.update(0.05)
    expect([...sim.players.values()]).toMatchObject([{ status: 'downed' }, { status: 'active', wounded: 0, drugged: 0 }])
  })

  it('lets the Surgeon give up on two who keep hiding from him', () => {
    const { sim } = createTeam(2, 1, SHARED_NIGHT)
    const [player, friend] = sim.standing()
    Object.assign(sim.surgeon, { body: { ...LOBBY }, state: 'hunt', target: player.id, chargeIn: 1 })
    sim.surgeon.update(0.05)
    for (let time = 0; time < TURNS.chaseSeconds; time += 0.1) {
      for (const { body } of [player, friend]) Object.assign(body, LOBBY, { z: LOBBY.z + 9 })
      Object.assign(sim.surgeon, { body: { ...LOBBY }, since: 0, chargeIn: 1 })
      sim.surgeon.update(0.1)
    }
    sim.surgeon.update(0.1)
    expect(sim.surgeon.prey).toBeNull()
  })

  it('does not hold anybody back on the other nights', () => {
    const { sim, player, friend } = corner(2, FIGHT_NIGHT)
    friend.held = true
    sim.capture(player)
    expect(sim.turns.allows('monster', friend)).toBe(true)
  })
})

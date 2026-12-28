import { describe, expect, it } from 'vitest'
import { START } from '../../shared/map/building.ts'
import { getRules } from '../../shared/game/nights.ts'
import { BLEED_SECONDS, RESPAWN_SECONDS, SHELTER_SECONDS, SURGEON, SURGEON_ARRIVAL, WARNING_SECONDS, isBottle, weaponRules } from '../../shared/game/rules.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { carry, tick } from '../support/bot.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { bottleNights, FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { LOBBY } from '../support/places.ts'

const beside = { ...LOBBY, x: LOBBY.x + 0.6 }

function meeting(size: number, night: number) {
  const { sim } = createTeam(size, 1, night)
  sim.monster.place(beside, false)
  const [player, friend] = sim.standing()
  player.body = { ...LOBBY }
  sim.drain()
  return { sim, player, friend }
}

function secondsUntil(sim: ReturnType<typeof meeting>['sim'], type: GameEvent['type']) {
  for (let time = 0; time < 30; time += 0.05) {
    sim.update(0.05)
    if (sim.drain().some((event) => event.type === type)) return time
  }
  return Infinity
}

describe('a fair night', () => {
  it('leaves everyone alone for the first 40 seconds', () => {
    for (const size of teamSizes) for (const night of bottleNights) expect(getRules(night, size).arrival).toBeGreaterThanOrEqual(40)
    expect(SURGEON_ARRIVAL + SURGEON.noticeSeconds + weaponRules.syringe.windUp).toBeGreaterThan(39)
  })

  it('can still be won when every bottle has been thrown', () => {
    const { sim } = createTeam(2, 1, 2)
    sim.monster.arrive = () => undefined
    sim.layBottles()
    const [player] = sim.standing()
    sim.supplies.items = sim.supplies.items.filter(({ kind }) => !isBottle(kind))
    carry(player, ['can'])
    sim.act(player.id, { type: 'throw', yaw: 0, pitch: 0 })
    tick(sim, 3)
    expect(sim.supplies.items.filter(({ kind }) => isBottle(kind)).length).toBeGreaterThanOrEqual(sim.quota)
  })
})

describe('a catch', () => {
  it.each(bottleNights)('comes after he has been heard on night %i', (night) => {
    const { sim, player } = meeting(2, night)
    player.yaw = Math.PI / 2
    expect(secondsUntil(sim, 'chase')).toBeLessThan(30)
    expect(player.status).toBe('active')
    expect(secondsUntil(sim, 'caught')).toBeGreaterThan(WARNING_SECONDS - 0.1)
  })

  it('cannot follow right after a friend has helped', () => {
    const { sim, player, friend } = meeting(2, FIGHT_NIGHT)
    sim.capture(player)
    friend.body = { ...LOBBY, z: LOBBY.z + 1 }
    sim.act(friend.id, { type: 'hold', kind: 'revive', player: player.id })
    sim.monster.arrive = () => undefined
    while (player.status === 'downed') {
      sim.monster.state = 'absent'
      sim.update(0.05)
    }
    friend.body = { ...START }
    sim.monster.place(beside, false)
    sim.monster.alert(player)
    tick(sim, SHELTER_SECONDS - 0.5)
    expect(player.status).toBe('active')
  })
})

describe('a dead player', () => {
  const dying = (night = 1) => {
    const { sim } = createTeam(2, 1, night)
    sim.monster.arrive = () => undefined
    sim.surgeon.scheduleReturn(Infinity)
    const [player, friend] = sim.standing()
    player.body = { ...LOBBY }
    sim.capture(player)
    tick(sim, BLEED_SECONDS + 0.5)
    expect(player.status).toBe('dead')
    return { sim, player, friend }
  }

  it('wakes up by the entrance after a while', () => {
    const { sim, player } = dying()
    tick(sim, RESPAWN_SECONDS - 2)
    expect(player.status).toBe('dead')
    tick(sim, 3)
    expect(player).toMatchObject({ status: 'active', bag: [], body: { floor: START.floor, z: START.z } })
  })

  it('stays dead on the night of the Surgeon', () => {
    const { sim, player } = dying(SURGEON_NIGHT)
    tick(sim, RESPAWN_SECONDS + 2)
    expect(player.status).toBe('dead')
  })

  it('does not save a team that has nobody left standing', () => {
    const { sim, friend } = dying()
    sim.capture(friend)
    expect(sim.phase).toBe('lost')
  })
})

import { describe, expect, it } from 'vitest'
import { EXIT, NEST } from '../../shared/map/building.ts'
import { FALSE_ENDING_SECONDS, SURGEON_ARRIVAL } from '../../shared/game/rules.ts'
import { FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { tick } from '../support/bot.ts'
import { createTeam, teamSizes } from '../support/team.ts'

function bringHome() {
  const { sim, team } = createTeam(1, 1, FIGHT_NIGHT)
  const [player] = sim.standing()
  Object.assign(player, { bag: ['last'], body: { ...NEST } })
  sim.act(player.id, { type: 'nest' })
  return { sim, team, player }
}

describe('the false ending', () => {
  it('announces the win, holds it, and then breaks into a sixth night', () => {
    const { sim } = bringHome()
    expect(sim.snapshot()).toMatchObject({ phase: 'ending', night: FIGHT_NIGHT, ending: 'home', surgeon: null })
    tick(sim, FALSE_ENDING_SECONDS - 1)
    expect(sim.phase).toBe('ending')
    tick(sim, 1.5)
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SURGEON_NIGHT, ending: null, monster: { state: 'absent' }, finale: { foe: 'surgeon', stage: 0 } })
  })

  it('takes along whoever joins during it, and does not wait for a host who left', () => {
    const { sim } = bringHome()
    sim.addPlayer('late', 'Late')
    sim.removePlayer('p0')
    expect(sim.phase).toBe('ending')
    tick(sim, FALSE_ENDING_SECONDS + 0.5)
    const { phase, night, players } = sim.snapshot('late')
    expect({ phase, night }).toEqual({ phase: 'playing', night: SURGEON_NIGHT })
    expect(players).toMatchObject([{ id: 'late', host: true, status: 'active' }])
  })

  it('leaves the players a moment before the Surgeon comes', () => {
    const { sim } = createTeam(1, 1, SURGEON_NIGHT)
    tick(sim, SURGEON_ARRIVAL - 1)
    expect(sim.snapshot().surgeon).toBeNull()
    tick(sim, 3)
    expect(sim.snapshot().surgeon).not.toBeNull()
  })
})

describe('the sixth night', () => {
  const seeds = Array.from({ length: 32 }, (_, index) => index + 97)
  const cases = teamSizes.flatMap((size) => ['won', 'lost'].map((outcome) => ({ size, outcome })))

  it.each(cases)('can reach $outcome with $size', { timeout: 120_000 }, ({ size, outcome }) => {
    const reaches = (seed: number) => {
      const { sim, team } = createTeam(size, seed, SURGEON_NIGHT)
      team.play(1200)
      return sim.phase === outcome
    }
    expect(seeds.some(reaches)).toBe(true)
  })

  it('opens the way out only once the Surgeon has lost every weapon', () => {
    const { sim } = createTeam(1, 1, SURGEON_NIGHT)
    sim.surgeon.scheduleReturn(Infinity)
    const [player] = sim.standing()
    const leave = () => {
      player.body = { ...EXIT }
      sim.act(player.id, { type: 'exit' })
      return player.status
    }
    for (let stage = 0; stage < 3; stage++) {
      expect(sim.finale!.view().stage).toBe(stage)
      expect(leave()).toBe('active')
      sim.finale!.next()
    }
    expect(leave()).toBe('left')
    expect(sim.snapshot()).toMatchObject({ phase: 'won', ending: null })
    tick(sim, FALSE_ENDING_SECONDS + 2)
    expect(sim.phase).toBe('won')
    sim.addPlayer('late', 'Late')
    sim.removePlayer(player.id)
    sim.proceed('late')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SURGEON_NIGHT + 1, players: [{ id: 'late', host: true, status: 'active' }] })
  })

  it('takes everyone who got out along to the next night', () => {
    const { sim } = createTeam(3, 1, SURGEON_NIGHT)
    for (let stage = 0; stage < 3; stage++) sim.finale!.next()
    for (const player of [...sim.standing()]) {
      player.body = { ...EXIT }
      sim.act(player.id, { type: 'exit' })
    }
    expect(sim.snapshot().players.map(({ status }) => status)).toEqual(['left', 'left', 'left'])
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SURGEON_NIGHT + 1, players: [{ status: 'active', host: true }, { status: 'active' }, { status: 'active' }] })
  })

  it('starts again from the sixth night after a loss', () => {
    const { sim, team } = createTeam(1, 1, SURGEON_NIGHT)
    team.idle.add('p0')
    team.play(1200)
    expect(sim.phase).toBe('lost')
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SURGEON_NIGHT, traps: [], finale: { stage: 0 } })
  })
})

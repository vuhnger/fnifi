import { describe, expect, it } from 'vitest'
import { BAIT, LAST_BLEED_SECONDS, RELEASE_SECONDS, RESPAWN_SECONDS } from '../../shared/game/rules.ts'
import { SHARED_NIGHT } from '../support/nights.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { type GameEvent, finaleStages } from '../../shared/game/state.ts'
import { roomAt } from '../../shared/map/building.ts'
import { tick } from '../support/bot.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { LOBBY } from '../support/places.ts'

type StageName = (typeof finaleStages.both)[number]

const AWAY = { floor: 1, x: 55, z: 6 } as const

function open(stage: StageName, size = 1) {
  const { sim, team } = createTeam(size, 1, SHARED_NIGHT)
  while (getStage(sim) !== stage) sim.finale!.next()
  sim.drain()
  return { sim, team, players: sim.standing() }
}

const getStage = (sim: Simulation) => finaleStages.both[sim.finale!.view().stage]

function meet(sim: Simulation, surgeon: { floor: 0 | 1; x: number; z: number }) {
  sim.monster.place({ ...LOBBY }, false)
  Object.assign(sim.surgeon, { body: { ...surgeon }, state: 'stalk' })
}

describe('the night they share', () => {
  const seeds = Array.from({ length: 32 }, (_, index) => index + 1)
  const cases = teamSizes.flatMap((size) => (['won', 'lost'] as const).map((outcome) => ({ size, outcome })))

  it.each(cases)('can reach $outcome with $size', { timeout: 240_000 }, ({ size, outcome }) => {
    const reaches = (seed: number) => {
      const { sim, team } = createTeam(size, seed, SHARED_NIGHT)
      if (outcome === 'lost') team.idle.add('p0')
      team.play(1500)
      return sim.phase === outcome
    }
    expect(seeds.some(reaches)).toBe(true)
  })

  it('brings both of them, and nobody else', () => {
    const { sim } = createTeam(1, 1, SHARED_NIGHT)
    const present = new Set<string>()
    tick(sim, 240, () => {
      const [player] = sim.players.values()
      Object.assign(player, { sheltered: 1 })
      for (const foe of ['monster', 'surgeon'] as const) if (sim[foe].state !== 'absent') present.add(foe)
    })
    expect(present).toEqual(new Set(['monster', 'surgeon']))
  })

  it('starts from its first part again after a loss', () => {
    const { sim } = open('cage', 3)
    for (const player of sim.standing()) sim.capture(player, 'caught', 'surgeon')
    tick(sim, LAST_BLEED_SECONDS[2] + 10)
    for (const player of sim.standing()) sim.capture(player)
    expect(sim.snapshot()).toMatchObject({ phase: 'lost', night: SHARED_NIGHT })
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SHARED_NIGHT, traps: [], surgeon: null, monster: { state: 'absent' }, finale: { foe: 'both', stage: 0 } })
  })
})

describe('being caught on the night they share', () => {
  it.each([undefined, 'surgeon'] as const)('is forgiven once to somebody alone, whoever does it (%s)', (by) => {
    const { sim, players: [player] } = open('errand')
    sim.capture(player, 'caught', by)
    expect(player).toMatchObject({ status: 'downed', recovering: true })
    tick(sim, 30, () => sim.surgeon.withdraw())
    expect(player.status).toBe('active')
    sim.capture(player, 'caught', by)
    expect(sim.phase).toBe('lost')
  })

  it('is forgiven again once somebody alone has finished the part they are on', () => {
    const { sim, players: [player] } = open('errand')
    sim.capture(player)
    tick(sim, 30, () => sim.surgeon.withdraw())
    sim.finale!.next()
    sim.capture(player)
    expect(player).toMatchObject({ status: 'downed', recovering: true })
    expect(sim.phase).toBe('playing')
  })

  it('kills until the others finish the part they are on', () => {
    const { sim, players: [player, friend] } = open('errand', 2)
    sim.capture(player)
    tick(sim, LAST_BLEED_SECONDS[1] + RESPAWN_SECONDS + 5, () => Object.assign(friend, { sheltered: 1 }))
    expect(player.status).toBe('dead')
    sim.finale!.next()
    expect(player.status).toBe('active')
  })

  it('tells who did it', () => {
    const { sim, players: [player, friend] } = open('errand', 2)
    sim.capture(player, 'caught', 'surgeon')
    sim.capture(friend)
    const caught = sim.drain().filter((event): event is Extract<GameEvent, { type: 'caught' }> => event.type === 'caught')
    expect(caught.map(({ by }) => by)).toEqual(['surgeon', undefined])
  })
})

describe('giving him to the Surgeon', () => {
  it('counts only once the Surgeon has got to him', () => {
    const { sim } = open('bait')
    meet(sim, { ...LOBBY, x: LOBBY.x + 8 })
    tick(sim, 0.1)
    expect(sim.finale!.view().vulnerable).toBe(true)
    sim.monster.stun()
    tick(sim, 0.2)
    expect(sim.finale!.view().progress).toBe(0)
    tick(sim, BAIT.seconds, () => Object.assign([...sim.players.values()][0], { sheltered: 1 }))
    expect(getStage(sim)).toBe('cage')
    expect(sim.monster.state).not.toBe('stunned')
  })

  it('does nothing while the Surgeon is on another floor', () => {
    const { sim } = open('bait')
    meet(sim, AWAY)
    tick(sim, 0.1)
    expect(sim.finale!.view().vulnerable).toBe(false)
    sim.monster.stun()
    tick(sim, 3)
    expect(sim.finale!.view()).toMatchObject({ progress: 0 })
  })

  it('takes more rounds the more they are', () => {
    expect([...BAIT.rounds]).toEqual([...BAIT.rounds].sort((a, b) => a - b))
    expect(BAIT.rounds).toHaveLength(teamSizes.length)
  })
})

describe('the last way out', () => {
  it('opens while he is locked in, and he is let out later', () => {
    const { sim, players: [player] } = open('escape')
    sim.surgeon.scheduleReturn(Infinity)
    sim.monster.place({ ...LOBBY }, false)
    sim.monster.imprison()
    const cell = roomAt(LOBBY.floor, LOBBY.x, LOBBY.z)
    let hasLeft = false
    const wait = (seconds: number) => tick(sim, seconds, () => {
      Object.assign(player, { sheltered: 1 })
      hasLeft ||= roomAt(sim.monster.body.floor, sim.monster.body.x, sim.monster.body.z) !== cell
    })
    expect(sim.exitOpen).toBe(true)
    wait(RELEASE_SECONDS.alone - 1)
    expect(hasLeft).toBe(false)
    wait(60)
    expect(hasLeft).toBe(true)
  })
})

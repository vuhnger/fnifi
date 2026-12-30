import { describe, expect, it } from 'vitest'
import { bearing } from '../../shared/common/math.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { SPEED, TODDLER } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import { type GameEvent, type ToddlerMood, type ToddlerView, finaleStages } from '../../shared/game/state.ts'
import { EXIT } from '../../shared/map/building.ts'
import type { Body } from '../../shared/map/world.ts'
import { tick } from '../support/bot.ts'
import { teamAgainst, teamSizes } from '../support/team.ts'

type StageName = (typeof finaleStages.toddler)[number]

const FAR: Body = { floor: 0, x: 30, z: 16 }

const currentStage = (sim: Simulation) => finaleStages.toddler[sim.finale!.view().stage]
const currentScene = (sim: Simulation) => sim.finale!.view().scene as ToddlerView
const toddlerActs = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'toddler' ? [event.act] : []))
const put = (player: Player, body: Body, light = false) => Object.assign(player, { body: { floor: body.floor, x: body.x, z: body.z }, light, speed: 0 })

function open(stage: StageName, size = 1, seed = 1) {
  const { sim, team } = teamAgainst('toddler', size, seed)
  while (currentStage(sim) !== stage) sim.finale!.next()
  for (const player of sim.players.values()) put(player, FAR)
  tick(sim, 0.2)
  sim.drain()
  return { sim, team, players: [...sim.players.values()] }
}

function until(sim: Simulation, mood: ToddlerMood, each?: () => void) {
  for (let time = 0; time < 60 && currentScene(sim).mood !== mood; time += 0.05) {
    each?.()
    sim.update(0.05)
  }
  expect(currentScene(sim).mood).toBe(mood)
}

const front = ({ floor, x, z, yaw }: ToddlerView, metres: number): Body => ({ floor, x: x + Math.sin(yaw) * metres, z: z + Math.cos(yaw) * metres })

function snatch(sim: Simulation, player: Player) {
  const { floor, x, z } = currentScene(sim)
  until(sim, 'look', () => put(player, { floor, x: x + 1, z: z + 4 }))
  until(sim, 'lift', () => Object.assign(player, { speed: 2 }))
  expect(player.taken).toBe('lifted')
}

describe('the toddler fight', () => {
  const seeds = [1, 2, 3, 4, 5, 6]

  it.each(teamSizes)('can be won by %i', { timeout: 120_000 }, (size) => {
    expect(seeds.some((seed) => {
      const { sim, team } = teamAgainst('toddler', size, seed)
      team.play(900)
      return sim.phase === 'won'
    })).toBe(true)
  })

  it('never ends by itself', () => {
    const { sim } = open('play')
    tick(sim, 200)
    expect(currentStage(sim)).toBe('play')
    expect(sim.phase).toBe('playing')
  })
})

describe('what it does with players', () => {
  it('leaves those alone who stand still', () => {
    const { sim, players: [player] } = open('play')
    put(player, { floor: 0, x: 97, z: 11 })
    tick(sim, 40)
    expect(toddlerActs(sim.drain())).toEqual(expect.arrayContaining(['giggle', 'look']))
    expect(player.taken).toBeNull()
  })

  it.each([
    ['sneaking', 6, { speed: SPEED.crouch, crouched: true }, false],
    ['sneaking close by', 3, { speed: SPEED.crouch, crouched: true }, true],
    ['crouched but fast', 6, { speed: SPEED.sprint, crouched: true }, true],
    ['walking', 6, { speed: SPEED.walk, crouched: false }, true],
    ['slow on their feet', 6, { speed: SPEED.crouch, crouched: false }, true],
  ] as const)('looks at somebody %s, %i m away', (_, metres, manner, isNoticed) => {
    const { sim, players: [player] } = open('play')
    const { floor, x, z } = currentScene(sim)
    const at = { floor, x: x + 1, z: z + Math.sqrt(metres ** 2 - 1) }
    until(sim, 'look', () => put(player, at))
    until(sim, isNoticed ? 'lunge' : 'cover', () => Object.assign(player, manner))
    expect(toddlerActs(sim.drain()).includes('lunge')).toBe(isNoticed)
  })

  it('looks at somebody who winds a box, also crouched', () => {
    const { sim, players: [player] } = open('play')
    const [box] = currentScene(sim).boxes
    until(sim, 'look', () => put(player, box))
    player.crouched = true
    sim.act(player.id, { type: 'hold', kind: 'toy', toy: 0 })
    until(sim, 'lunge')
    expect(currentScene(sim).target).toBe(player.id)
  })

  it('lifts who moves, and drops who gets no help', () => {
    const { sim, players: [player] } = open('play', 2)
    snatch(sim, player)
    tick(sim, 2)
    expect(player.height).toBeCloseTo(TODDLER.lift.height)
    tick(sim, 5)
    expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'caught', player: player.id, by: 'toddler' }))
    expect(player).toMatchObject({ status: 'downed', taken: null, height: 0 })
  })

  it.each([['front', 1, true], ['back', -1, false]] as const)('minds a light from the %s', (_, side, isFreed) => {
    const { sim, players: [player, friend] } = open('play', 2)
    snatch(sim, player)
    const scene = currentScene(sim)
    put(friend, front(scene, 3 * side), true)
    friend.yaw = bearing(friend.body, scene)
    tick(sim, 4)
    expect(player.status === 'active' && player.taken === null).toBe(isFreed)
  })

  it('is not hurried by a flood of messages', () => {
    const { sim, players: [player] } = open('play', 2)
    snatch(sim, player)
    for (let index = 0; index < 500; index++) sim.act(player.id, { type: 'struggle' })
    sim.update(0.05)
    expect(player.taken).toBe('lifted')
  })

  it('lets somebody alone struggle free once', () => {
    const { sim, players: [player] } = open('play')
    snatch(sim, player)
    tick(sim, 4.9, () => sim.act(player.id, { type: 'struggle' }))
    expect(player).toMatchObject({ status: 'active', taken: null, height: 0 })
  })

  it('keeps a lifted player where it holds them', () => {
    const { sim, players: [player] } = open('play', 2)
    snatch(sim, player)
    sim.applyInput(player.id, { ...FAR, yaw: 1, pitch: 0, crouched: false, height: 0, light: false })
    sim.update(0.05)
    expect(player.body.x).toBeGreaterThan(85)
    expect(player.height).toBeGreaterThan(0)
  })
})

describe('a lookout', () => {
  it('sees where it is', () => {
    const { sim, players: [player] } = open('play', 2)
    sim.capture(player)
    const { x, z, yaw } = currentScene(sim)
    expect(sim.snapshot(player.id).lookout!.hunters).toContainEqual({ floor: 0, x, z, yaw })
  })
})

describe('leading it', () => {
  const place = (sim: Simulation, player: Player, metres: number, light: boolean) => {
    const { x, z } = currentScene(sim)
    put(player, z < 14 ? { floor: 0, x: 96.9, z: Math.max(z + metres, 14) } : { floor: 0, x: x - metres, z: 16.6 }, light)
  }

  it('follows a light, not a player in the dark', () => {
    const { sim, players: [player] } = open('lead', 2)
    const { z } = currentScene(sim)
    tick(sim, 3, () => place(sim, player, 5.5, false))
    expect(currentScene(sim).z).toBeCloseTo(z)
    tick(sim, 3, () => place(sim, player, 5.5, true))
    expect(currentScene(sim).z).toBeGreaterThan(z + 1)
  })

  it('gives those beside it time to get away', () => {
    const { sim, players: [player] } = open('play', 2)
    put(player, front(currentScene(sim), 2))
    sim.finale!.next()
    tick(sim, TODDLER.lift.shelter - 0.5)
    expect(player.taken).toBeNull()
  })

  it('tires of one leader, and reaches for them when nobody takes over', () => {
    const { sim, players: [player] } = open('lead', 2)
    tick(sim, 12, () => place(sim, player, 5.5, true))
    expect(toddlerActs(sim.drain())).toContain('lunge')
  })

  it.each(['at the start', 'after it sulked'])('leaves enough light to lead it, %s', (moment) => {
    const { sim, players } = open('play', 2)
    for (const player of players) player.battery = 0
    sim.finale!.next()
    if (moment === 'after it sulked') {
      for (const player of players) put(Object.assign(player, { battery: 0 }), FAR)
      until(sim, 'sulk')
      until(sim, 'crawl')
    }
    expect(players.map(({ battery }) => battery >= TODDLER.minimumBattery)).toEqual([true, true])
  })

  it('goes back when nobody plays', () => {
    const { sim, players: [player] } = open('lead', 2)
    tick(sim, 5, () => place(sim, player, 5.5, true))
    const { z } = currentScene(sim)
    put(player, FAR)
    until(sim, 'sulk')
    tick(sim, 3)
    expect(currentScene(sim).z).toBeLessThan(z)
  })
})

describe('the music boxes', () => {
  const start = (stage: StageName = 'play') => {
    const { sim, players: [player] } = open(stage, 2)
    const [box] = currentScene(sim).boxes
    put(player, box)
    return { sim, player, box }
  }

  it('play when somebody has wound them, and stop', () => {
    const { sim, player } = start()
    sim.act(player.id, { type: 'hold', kind: 'toy', toy: 0 })
    tick(sim, TODDLER.windSeconds + 0.2)
    expect(currentScene(sim).boxes[0].left).toBeGreaterThan(20)
    expect(player.hold).toBeNull()
    put(player, FAR)
    tick(sim, 40)
    expect(currentScene(sim).boxes[0].left).toBe(0)
    expect(toddlerActs(sim.drain())).toEqual(expect.arrayContaining(['wound', 'stopped']))
  })

  it.each([1, 99, 4])('cannot be wound from where nobody stands: %i', (toy) => {
    const { sim, player } = start()
    sim.act(player.id, { type: 'hold', kind: 'toy', toy })
    expect(player.hold).toBeNull()
  })

  it.each(['lead', 'sneak'] as const)('are not there in %s', (stage) => {
    const { sim, players: [player] } = open(stage)
    sim.act(player.id, { type: 'hold', kind: 'toy', toy: 0 })
    expect(player.hold).toBeNull()
    expect(currentScene(sim).boxes).toHaveLength(0)
  })

  it.each([-1, 1.5, '0', null, undefined, 1e10])('reject %s as a number', (toy) => {
    const message = (number: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'hold', kind: 'toy', toy: number } }))
    expect(message(toy)).toBeNull()
    expect(message(1)).not.toBeNull()
  })

  it('cannot be wound outside this fight', () => {
    const { sim } = teamAgainst('crowd', 1, 1)
    sim.act('p0', { type: 'hold', kind: 'toy', toy: 0 })
    expect(sim.players.get('p0')!.hold).toBeNull()
  })
})

describe('a player nobody expects', () => {
  const troubles = {
    downed: (sim: Simulation, player: Player) => sim.capture(player, 'caught', 'toddler'),
    disconnected: (sim: Simulation, player: Player) => sim.disconnect(player.id),
    removed: (sim: Simulation, player: Player) => sim.removePlayer(player.id),
    hidden: (_: Simulation, player: Player) => Object.assign(player, { status: 'hidden', locker: 0 }),
  }
  const names = Object.keys(troubles) as (keyof typeof troubles)[]
  const cases = finaleStages.toddler.flatMap((stage) => names.map((trouble) => ({ stage, trouble })))

  it.each(cases)('$trouble in $stage leaves the fight running for the others', ({ stage, trouble }) => {
    const { sim, players: [player] } = open(stage, 3)
    put(player, front(currentScene(sim), 3), true)
    tick(sim, 2)
    troubles[trouble](sim, player)
    tick(sim, 12)
    expect(sim.phase).toBe('playing')
    expect(Number.isFinite(currentScene(sim).x + currentScene(sim).z)).toBe(true)
    if (trouble === 'disconnected') {
      sim.reconnect(player.id)
      tick(sim, 1)
      expect(player.taken).toBeNull()
    }
  })

  it.each(names)('is let go when lifted and then %s', (trouble) => {
    const { sim, players: [player] } = open('play', 2)
    snatch(sim, player)
    troubles[trouble](sim, player)
    tick(sim, 1)
    expect(currentScene(sim).mood).not.toBe('lift')
    expect(currentScene(sim).target).toBeNull()
    expect(player.taken).toBeNull()
  })

  it('gets the dead back when the next part opens', () => {
    const { sim, players: [player] } = open('play', 2)
    sim.capture(player, 'caught', 'toddler')
    tick(sim, 200)
    expect(player.status).toBe('dead')
    sim.finale!.next()
    expect(player.status).toBe('active')
  })
})

describe('the way out', () => {
  it('is open only in the last part', () => {
    for (const stage of finaleStages.toddler) {
      const { sim, players: [player] } = open(stage)
      put(player, EXIT)
      sim.act(player.id, { type: 'exit' })
      expect(sim.phase).toBe(stage === 'sneak' ? 'won' : 'playing')
    }
  })

  it.each([['shout', 'stir'], ['whisper', 'sleep']] as const)('after a %s finds it in %s', (sound, mood) => {
    const { sim } = open('sneak')
    sim.noise({ ...TODDLER.bed, x: TODDLER.bed.x + 5 }, sound === 'shout' ? 16 : 2)
    tick(sim, 0.2)
    expect(currentScene(sim).mood).toBe(mood)
  })
})

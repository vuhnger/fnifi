import { afterEach, describe, expect, it } from 'vitest'
import { bearing } from '../../shared/common/math.ts'
import { CROWD, MAX_PLAYERS } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import { type CrowdView, finaleStages } from '../../shared/game/state.ts'
import { EXIT, roomAt } from '../../shared/map/building.ts'
import { SIZE } from '../../shared/map/grid.ts'
import { type Body, gap } from '../../shared/map/world.ts'
import { readPack } from '../../shared/monster/pack.ts'
import { tick, walkPath } from '../support/bot.ts'
import { teamAgainst, teamSizes } from '../support/team.ts'

type StageName = (typeof finaleStages.crowd)[number]

const HALL: Body = { floor: 0, x: 126, z: 17 }
const FAR: Body = { floor: 0, x: 30, z: 16 }

const currentStage = (sim: Simulation) => finaleStages.crowd[sim.finale!.view().stage]
const currentScene = (sim: Simulation) => sim.finale!.view().scene as CrowdView
const readFigures = (sim: Simulation) => readPack(currentScene(sim).pack)
const clinging = (sim: Simulation) => readFigures(sim).filter(({ mode }) => mode === 'cling').length
const isValid = (sim: Simulation) => readFigures(sim).every(({ x, z, mode }) => Number.isFinite(x + z) && mode !== undefined)

function open(stage: StageName, size = 1, seed = 1) {
  const { sim, team } = teamAgainst('crowd', size, seed)
  while (currentStage(sim) !== stage) sim.finale!.next()
  tick(sim, 0.2)
  sim.drain()
  return { sim, team, players: [...sim.players.values()] }
}

const put = (player: Player, body: Body, light = false) => Object.assign(player, { body: { ...body }, light })

function swarm(sim: Simulation, player: Player, count = 1) {
  put(player, HALL)
  for (let time = 0; time < 60 && clinging(sim) < count; time += 0.1) sim.update(0.1)
  expect(clinging(sim)).toBeGreaterThanOrEqual(count)
}

describe('the start', () => {
  const { startDistance } = CROWD
  const settings: { startDistance: number } = CROWD

  afterEach(() => {
    settings.startDistance = startDistance
  })

  it('finds places as far from seven spread players as it can', () => {
    settings.startDistance = 1000
    const { sim, players } = open('herd', MAX_PLAYERS)
    const figures = readFigures(sim)
    expect(figures).toHaveLength(CROWD.size)
    const crowding = figures.map((figure) => figures.filter((neighbour) => gap(figure, neighbour) < SIZE).length)
    expect(Math.max(...crowding)).toBeLessThan(CROWD.early)
    const gaps = figures.map((figure) => Math.min(...players.map(({ body }) => gap(figure, body))))
    expect(Math.min(...gaps)).toBeGreaterThan(startDistance)
  })
})

describe('the crowd fight', () => {
  const seeds = Array.from({ length: 12 }, (_, index) => index + 1)

  it('says where they rush, and loses ground while too many are outside', () => {
    const { sim, team } = teamAgainst('crowd', 2, 1)
    team.play(900, () => currentScene(sim).rush !== null)
    const { rush } = currentScene(sim)
    expect(currentStage(sim)).toBe('hold')
    expect(roomAt(rush!.floor, rush!.x, rush!.z)?.id).not.toBe('canteen')
    const before = sim.finale!.view().progress
    for (const player of sim.players.values()) put(player, FAR)
    tick(sim, 60)
    expect(currentStage(sim)).toBe('hold')
    expect(currentScene(sim).inside).toBeLessThan(currentScene(sim).wanted)
    expect(sim.finale!.view().progress).toBeLessThan(before)
  })

  it.each(teamSizes)('can be won by %i', { timeout: 120_000 }, (size) => {
    expect(seeds.some((seed) => {
      const { sim, team } = teamAgainst('crowd', size, seed)
      team.play(900)
      return sim.phase === 'won'
    })).toBe(true)
  })

  it('is lost by somebody alone who does nothing', () => {
    const { sim, players: [player] } = open('herd')
    put(player, HALL)
    tick(sim, 240, () => {
      if (player.status === 'active') Object.assign(player, { sheltered: 0 })
    })
    expect(sim.phase).toBe('lost')
  })

  it('starts from the choice again after a loss', () => {
    const { sim, players } = open('hold', 2)
    for (const player of players) sim.capture(player, 'caught', 'crowd')
    tick(sim, 120)
    expect(sim.phase).toBe('lost')
    sim.proceed('p0')
    expect(sim.finale!.view()).toMatchObject({ foe: 'visit', stage: 0 })
    expect(sim.standing()).toHaveLength(2)
  })

  it.each(teamSizes)('starts mostly outside the canteen for %i', (size) => {
    for (const seed of seeds) expect(currentScene(teamAgainst('crowd', size, seed).sim).inside).toBe(CROWD.early)
  })

  it('asks more of a bigger team', () => {
    const wanted = teamSizes.map((size) => currentScene(open('herd', size).sim).wanted)
    expect(wanted).toEqual([...wanted].sort((a, b) => a - b))
    expect(Math.max(...wanted)).toBeLessThan(CROWD.size)
  })
})

describe('somebody alone in the crowd', () => {
  it('is held, and gets loose one by one', () => {
    const { sim, players: [player] } = open('herd')
    swarm(sim, player, CROWD.weary.held)
    expect(player.held).toBe(true)
    const before = clinging(sim)
    sim.act(player.id, { type: 'struggle' })
    sim.update(0.1)
    expect(clinging(sim)).toBeLessThanOrEqual(before)
    const { body } = player
    sim.applyInput(player.id, { ...body, x: body.x + 0.2, yaw: 0, pitch: 0, crouched: false, height: 0, light: false })
  })

  it('cannot shake them all off with a flood of messages', () => {
    const { sim, players: [player] } = open('herd')
    swarm(sim, player, 4)
    const before = clinging(sim)
    for (let index = 0; index < 500; index++) sim.act(player.id, { type: 'struggle' })
    const pack = sim.finale!.view().scene as CrowdView
    expect(pack.inside).toBeGreaterThanOrEqual(0)
    sim.update(0.11)
    expect(clinging(sim)).toBeGreaterThanOrEqual(before - 1)
  })

  it('is pulled down, by the crowd', () => {
    const { sim, players: [player] } = open('herd')
    put(player, HALL)
    tick(sim, 60, () => undefined)
    const caught = sim.drain().filter((event) => event.type === 'caught')
    expect(caught[0]).toMatchObject({ player: player.id, by: 'crowd' })
  })

  it('is freed when a friend comes close', () => {
    const { sim, players: [player, friend, other] } = open('herd', 3)
    put(friend, FAR)
    put(other, FAR)
    swarm(sim, player, 5)
    put(friend, { ...player.body, x: player.body.x + 1 })
    tick(sim, 0.3)
    expect(clinging(sim)).toBeLessThanOrEqual(CROWD.most.together * 2)
    expect(player.held).toBe(false)
  })

  it('is freed by the light of a friend further off', () => {
    const { sim, players: [player, friend, other] } = open('herd', 3)
    put(friend, FAR)
    put(other, FAR)
    swarm(sim, player, 5)
    const from = { floor: 0 as const, x: player.body.x - 5.5, z: player.body.z }
    put(friend, from, true)
    friend.yaw = bearing(from, player.body)
    tick(sim, 0.3)
    expect(clinging(sim)).toBeLessThanOrEqual(2)
  })
})

describe('a player nobody expects', () => {
  const troubles = {
    downed: (sim: Simulation, player: Player) => sim.capture(player, 'caught', 'crowd'),
    disconnected: (sim: Simulation, player: Player) => sim.disconnect(player.id),
    removed: (sim: Simulation, player: Player) => sim.removePlayer(player.id),
    hidden: (_: Simulation, player: Player) => Object.assign(player, { status: 'hidden', locker: 0 }),
  }
  const cases = finaleStages.crowd.flatMap((stage) => Object.keys(troubles).map((trouble) => ({ stage, trouble: trouble as keyof typeof troubles })))

  it.each(cases)('$trouble in $stage leaves the fight running for the others', ({ stage, trouble }) => {
    const { sim, players: [player, friend] } = open(stage, 3)
    const shelter = () => Object.assign(friend, { sheltered: 1 })
    put(player, HALL)
    tick(sim, 8, shelter)
    troubles[trouble](sim, player)
    tick(sim, 12, shelter)
    expect(isValid(sim)).toBe(true)
    expect(sim.phase).toBe('playing')
    if (player.status !== 'active') {
      sim.act(player.id, { type: 'struggle' })
      expect(player.held).toBe(false)
    }
    if (trouble === 'disconnected') {
      sim.reconnect(player.id)
      tick(sim, 1)
      expect(sim.phase).toBe('playing')
    }
  })

  it('ignores a struggle from somebody who is not here', () => {
    const { sim } = open('herd')
    expect(() => sim.act('nobody', { type: 'struggle' })).not.toThrow()
  })

  it('gets the dead back when the next part opens', () => {
    const { sim, players: [player, friend] } = open('herd', 2)
    sim.capture(player, 'caught', 'crowd')
    tick(sim, 200, () => Object.assign(friend, { sheltered: 1 }))
    expect(player.status).toBe('dead')
    sim.finale!.next()
    expect(player.status).toBe('active')
  })
})

describe('the way out', () => {
  const rows = (sim: Simulation) => readFigures(sim).filter(({ mode }) => mode === 'rest').length

  it('has all of them standing in rows, out of the way of every player', () => {
    const { sim, players } = open('leave', 7)
    expect(rows(sim)).toBe(CROWD.size)
    for (const figure of readFigures(sim)) {
      expect(roomAt(EXIT.floor, figure.x, figure.z)?.id).toBe('corridor0')
      for (const { body } of players) expect(Math.hypot(figure.x - body.x, figure.z - body.z)).toBeGreaterThan(1.2)
    }
  })

  it('lets somebody through who sneaks in the dark', () => {
    const { sim, players: [player] } = open('leave')
    put(player, { floor: 0, x: 98.35, z: 8 })
    walkPath(sim, player.id, EXIT, 1.2)
    expect(rows(sim)).toBe(CROWD.size)
    sim.act(player.id, { type: 'exit' })
    expect(sim.phase).toBe('won')
  })

  it('wakes those who hear a shout or feel a light', () => {
    const { sim, players: [player] } = open('leave')
    put(player, { floor: 0, x: 98.35, z: 13 })
    sim.act(player.id, { type: 'shout', call: 'help' })
    tick(sim, 0.5)
    expect(rows(sim)).toBeLessThan(CROWD.size)
    const next = open('leave')
    const [bearer] = next.players
    put(bearer, { floor: 0, x: 98.35, z: 16.4 }, true)
    bearer.yaw = bearing(bearer.body, { x: 104, z: 16.4 })
    tick(next.sim, 0.5)
    expect(rows(next.sim)).toBeLessThan(CROWD.size)
  })

  it('lets nobody out before it opens', () => {
    for (const stage of ['herd', 'hold'] as const) {
      const { sim, players: [player] } = open(stage)
      put(player, EXIT)
      sim.act(player.id, { type: 'exit' })
      expect(sim.phase).toBe('playing')
    }
  })
})

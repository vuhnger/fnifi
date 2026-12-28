import { describe, expect, it } from 'vitest'
import { AIR, SWIM } from '../../shared/game/rules.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { EXIT } from '../../shared/map/building.ts'
import { ENTRY, POND_EDGE, POND_FLOOR, SURFACE, bottleSpots, isInPond, pockets, pondRooms, span, valveSpots } from '../../shared/map/pond.ts'
import { World } from '../../shared/map/world.ts'
import { swimmerSpot } from '../../shared/player/swimming.ts'
import { Walker } from '../../src/game/player/walker.ts'
import { carry } from '../support/bot.ts'
import { createCrew, dive, createInput, put } from '../support/divers.ts'
import { runUntil } from '../support/run.ts'

const DEEP = { x: ENTRY.x, y: 14, z: ENTRY.z - 6 }
const breath = pockets.map((pocket) => ({ ...pocket, y: pocket.y - SWIM.radius }))

describe('the way into the pond', () => {
  it('is open on its own night only, and only from the edge', () => {
    const calm = new Simulation(3)
    const other = calm.addPlayer('a', 'Ada')!
    calm.startNight(1)
    dive(calm, other)
    expect(isInPond(other.body)).toBe(false)
    const { sim, player } = createCrew(1, 1, false)
    sim.act(player.id, { type: 'dive' })
    expect(isInPond(player.body)).toBe(false)
    dive(sim, player)
    expect(isInPond(player.body)).toBe(true)
  })

  it('leads back up from the surface and nowhere else', () => {
    const { sim, player } = createCrew(1)
    put(sim, player, DEEP)
    sim.act(player.id, { type: 'dive' })
    expect(isInPond(player.body)).toBe(true)
    put(sim, player, { ...ENTRY, y: SURFACE - 0.2 })
    sim.act(player.id, { type: 'dive' })
    expect(player).toMatchObject({ body: POND_EDGE, height: 0, status: 'active' })
  })
})

describe('swimming', () => {
  const swimmer = () => {
    const { sim, player } = createCrew(1)
    put(sim, player, DEEP)
    return { sim, player }
  }

  it.each([
    ['far away', { x: DEEP.x + 6, y: DEEP.y, z: DEEP.z }],
    ['far up', { ...DEEP, y: SURFACE }],
    ['outside', { x: DEEP.x - 60, y: DEEP.y, z: DEEP.z }],
  ])('refuses a leap %s', (_, asked) => {
    const { sim, player } = swimmer()
    expect(sim.applyInput(player.id, createInput(player, asked))).toMatchObject({ body: { floor: POND_FLOOR, height: DEEP.y } })
    expect(swimmerSpot(player)).toEqual(DEEP)
  })

  it('refuses another floor from below, and the pond from the building', () => {
    const { sim, player } = swimmer()
    expect(sim.applyInput(player.id, { ...createInput(player, DEEP), floor: 0, x: EXIT.x, z: EXIT.z, height: 0 })).not.toBeNull()
    expect(isInPond(player.body)).toBe(true)
    const { sim: dry, player: walker } = createCrew(1, 1, false)
    const before = { ...walker.body }
    expect(dry.applyInput(walker.id, { ...createInput(walker, DEEP), floor: POND_FLOOR })).not.toBeNull()
    expect(walker.body).toEqual(before)
  })

  it('never lets anyone through a wall', () => {
    const { sim, player } = createCrew(1)
    const [north] = pondRooms
    put(sim, player, { x: north.x0 + 1, y: north.y0 + 1, z: north.z0 + 1 })
    for (let step = 0; step < 60; step++) {
      sim.applyInput(player.id, createInput(player, { ...swimmerSpot(player), x: player.body.x - 0.2 }))
      sim.update(0.1)
    }
    expect(player.body.x).toBeGreaterThan(north.x0)
  })

  it.each([0, 0.9])('is no faster than a sprint over time, with a pull of %d', (pull) => {
    const { sim, player } = swimmer()
    put(sim, player, { ...DEEP, y: 5 })
    sim.diving.pull = pull
    let time = 0
    for (; time < 30 && player.height < SURFACE - 1; time += 0.05) {
      sim.applyInput(player.id, createInput(player, { ...swimmerSpot(player), y: player.height + 0.35 }))
      sim.diving.pull = pull
      sim.update(0.05)
      player.air = 1
    }
    expect((player.height - 5 - SWIM.burst) / time).toBeLessThan((SWIM.sprint - pull) * 1.45)
  })

  it('is predicted by the client the way the server decides it', () => {
    const { sim, player } = swimmer()
    const world = new World()
    const walker = new Walker({ ...player.body, height: player.height })
    const paths = [{ forward: 1, strafe: 0, yaw: 0.4, pitch: -0.5 }, { forward: 1, strafe: 1, yaw: 2.5, pitch: 0.3 }, { forward: -1, strafe: 0, yaw: -1.2, pitch: 0 }]
    for (let frame = 0; frame < 60 * 24; frame++) {
      const { yaw, pitch, ...intent } = paths[Math.floor(frame / 480)]
      Object.assign(walker, { yaw, pitch })
      walker.step(1 / 60, { ...intent, sprint: frame % 300 < 150, crouch: false }, world)
      if (frame % 3 === 0) expect(sim.applyInput(player.id, createInput(player, { x: walker.body.x, y: walker.height, z: walker.body.z }))).toBeNull()
      sim.update(1 / 60)
      player.air = 1
    }
    expect(span(swimmerSpot(player), DEEP)).toBeGreaterThan(1)
  })

  it('puts a corrected client back at the right depth', () => {
    const walker = new Walker({ floor: -1, x: POND_EDGE.x, z: POND_EDGE.z })
    walker.correct({ body: { floor: POND_FLOOR, x: DEEP.x, z: DEEP.z, height: DEEP.y }, asked: { ...POND_EDGE, height: 0 } }, new World())
    expect(walker).toMatchObject({ height: DEEP.y, body: { floor: POND_FLOOR } })
    walker.correct({ body: { ...POND_EDGE, height: 0 }, asked: { floor: POND_FLOOR, x: DEEP.x, z: DEEP.z, height: DEEP.y } }, new World())
    expect(walker).toMatchObject({ height: 0, body: POND_EDGE })
  })
})

describe('messages about the pond', () => {
  const input = { floor: POND_FLOOR, x: DEEP.x, z: DEEP.z, yaw: 0, pitch: 0, crouched: false, height: DEEP.y, light: true }
  const read = (message: object) => parseClientMessage(JSON.stringify(message))

  it.each([
    ['swimming', { t: 'input', corrections: 0, input }],
    ['diving', { t: 'act', action: { type: 'dive' } }],
    ['breathing', { t: 'act', action: { type: 'breathe' } }],
    ['sharing', { t: 'act', action: { type: 'hold', kind: 'air', player: 'a' } }],
    ['turning', { t: 'act', action: { type: 'hold', kind: 'valve', valve: 2 } }],
  ])('are read: %s', (_, message) => expect(read(message)).not.toBeNull())

  it.each([
    ['too high', { t: 'input', corrections: 0, input: { ...input, height: 60 } }],
    ['below the bottom', { t: 'input', corrections: 0, input: { ...input, height: -1 } }],
    ['no height', { t: 'input', corrections: 0, input: { ...input, height: null } }],
    ['flying indoors', { t: 'input', corrections: 0, input: { ...input, floor: 0 } }],
    ['another floor', { t: 'input', corrections: 0, input: { ...input, floor: 51 } }],
    ['negative valve', { t: 'act', action: { type: 'hold', kind: 'valve', valve: -1 } }],
    ['fractional valve', { t: 'act', action: { type: 'hold', kind: 'valve', valve: 0.5 } }],
    ['long name', { t: 'act', action: { type: 'hold', kind: 'air', player: 'a'.repeat(41) } }],
    ['extra field', { t: 'act', action: { type: 'dive', player: 'b' } }],
  ])('are refused: %s', (_, message) => expect(read(message)).toBeNull())

  it('do nothing when they ask for what is not there', () => {
    const { sim, players: [first, second] } = createCrew(2)
    put(sim, first, DEEP)
    put(sim, second, { ...DEEP, y: 5 })
    second.air = 0.1
    const actions = [
      { type: 'hold', kind: 'valve', valve: 99 },
      { type: 'hold', kind: 'air', player: first.id },
      { type: 'hold', kind: 'air', player: second.id },
      { type: 'hold', kind: 'air', player: '__proto__' },
      { type: 'hold', kind: 'revive', player: second.id },
      { type: 'hold', kind: 'machine' },
      { type: 'item', id: 9999 },
      { type: 'throw', yaw: 0, pitch: 0 },
      { type: 'gate' },
      { type: 'exit' },
      { type: 'breathe' },
      { type: 'emote', emote: 'row' },
    ] as const
    for (const action of actions) sim.act(first.id, action)
    expect(first).toMatchObject({ hold: null, status: 'active', height: DEEP.y, bag: [] })
    expect(second.air).toBe(0.1)
  })
})

describe('air', () => {
  it('runs out, gives a moment to gasp and then takes the diver', () => {
    const { sim, players: [player] } = createCrew(2)
    put(sim, player, DEEP)
    const time = runUntil(sim, 90, () => player.status === 'downed')
    expect(time).toBeGreaterThan(AIR.seconds)
    expect(time).toBeLessThan(AIR.seconds + AIR.gaspSeconds + 1)
    expect(sim.drain().filter((event) => event.type === 'drowned' && event.player === player.id)).toHaveLength(1)
  })

  it('comes back in every pocket, at the surface and on land', () => {
    for (const place of [...breath, { ...ENTRY, y: SURFACE }]) {
      const { sim, player } = createCrew(1)
      put(sim, player, place)
      player.air = 0.05
      runUntil(sim, AIR.fillSeconds + 1)
      expect(player.air).toBeGreaterThan(0.9)
    }
    const { sim, player } = createCrew(1, 1, false)
    player.air = 0
    runUntil(sim, AIR.fillSeconds + 1)
    expect(player.air).toBe(1)
  })

  it.each([
    { size: 1, place: breath[0] },
    { size: 2, place: breath[4] },
    { size: 7, place: { ...ENTRY, y: SURFACE } },
  ])('lasts for $size who stay where it is', ({ size, place }) => {
    const { sim, players } = createCrew(size)
    for (const player of players) put(sim, player, place)
    runUntil(sim, 240)
    expect(players.every(({ status }) => status === 'active')).toBe(true)
  })

  it('is in a bottle, once', () => {
    const { sim, player } = createCrew(1)
    put(sim, player, DEEP)
    carry(player, ['bottle'])
    player.air = 0.2
    sim.act(player.id, { type: 'breathe' })
    sim.act(player.id, { type: 'breathe' })
    expect(player.air).toBeCloseTo(0.2 + AIR.bottle)
    expect(player).toMatchObject({ bag: [], deliveries: [] })
  })

  it.each([
    { name: 'from the lungs', bag: [] as const, after: [0.5, 0.5] },
    { name: 'from a bottle', bag: ['can'] as const, after: [0.8, 0.2 + AIR.bottle] },
  ])('passes to a teammate $name', ({ bag, after }) => {
    const { sim, players: [giver, taker] } = createCrew(2)
    put(sim, giver, DEEP)
    put(sim, taker, { ...DEEP, x: DEEP.x + 1 })
    carry(giver, [...bag])
    Object.assign(giver, { air: 0.8 })
    Object.assign(taker, { air: 0.2 })
    sim.act(giver.id, { type: 'hold', kind: 'air', player: taker.id })
    runUntil(sim, 2, () => giver.hold === null)
    const spent = AIR.shareSeconds / AIR.seconds
    expect(giver.air).toBeCloseTo(after[0] - spent, 1)
    expect(taker.air).toBeCloseTo(after[1] - spent, 1)
    expect(giver.bag).toEqual([])
  })

  it('cannot be passed to one who has left, gone down or swum away', () => {
    for (const change of [{ status: 'downed' }, { status: 'away' }, { height: 4 }, { body: { ...POND_EDGE } }] as const) {
      const { sim, players: [giver, taker] } = createCrew(2)
      put(sim, giver, DEEP)
      put(sim, taker, DEEP)
      taker.air = 0.2
      Object.assign(taker, change)
      sim.act(giver.id, { type: 'hold', kind: 'air', player: taker.id })
      expect(giver.hold).toBeNull()
    }
  })
})

describe('things in the pond', () => {
  it('are taken only within reach, up and down included', () => {
    const { sim, player } = createCrew(1)
    const [spot] = bottleSpots
    const { id } = sim.supplies.lay('bottle', spot)
    put(sim, player, { ...spot, y: spot.y + 3.3 })
    sim.act(player.id, { type: 'item', id })
    expect(player.bag).toEqual([])
    put(sim, player, { ...spot, y: spot.y + 1 })
    sim.act(player.id, { type: 'item', id })
    expect(player.bag).toEqual(['bottle'])
  })

  it('stay within reach when a diver drops them', () => {
    const { sim, players: [player] } = createCrew(2)
    put(sim, player, DEEP)
    carry(player, ['bottle', 'can', 'large'])
    sim.capture(player)
    const lying = sim.supplies.items.filter(isInPond)
    expect(lying).toHaveLength(3)
    expect(lying.every((item) => bottleSpots.some((spot) => span(spot, item) < 0.1))).toBe(true)
  })

  it('include valves that keep what was turned', () => {
    const { sim, players } = createCrew(2)
    sim.finale!.next()
    sim.diving.lurker.withdraw()
    const [valve] = sim.diving.valves
    for (const player of players) put(sim, player, { ...valveSpots[valve.id], y: valveSpots[valve.id].y - 0.5 })
    sim.act(players[0].id, { type: 'hold', kind: 'valve', valve: valve.id })
    runUntil(sim, 3)
    const alone = valve.progress
    sim.act(players[0].id, { type: 'release' })
    runUntil(sim, 3)
    expect(valve.progress).toBe(alone)
    for (const { id } of players) sim.act(id, { type: 'hold', kind: 'valve', valve: valve.id })
    runUntil(sim, 3)
    expect(valve.progress - alone).toBeGreaterThan(alone * 1.3)
  })
})

import { describe, expect, it } from 'vitest'
import { START, roomAt, stairs } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { createRegion } from '../../shared/map/nav.ts'
import { ARRIVAL } from '../../shared/map/universe.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { LIFT } from '../../shared/objects/lift.ts'
import { CARRY, SPEED, getPace } from '../../shared/game/rules.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { Action, GameEvent, PlayerView } from '../../shared/game/state.ts'
import { canRest } from '../../shared/objectives/delivery.ts'
import { canUse, standAt } from '../../shared/objectives/sites.ts'
import { listGoals } from '../../src/game/player/guide.ts'
import { useTool } from '../../src/game/player/tools.ts'
import { Walker } from '../../src/game/player/walker.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { describeStep } from '../../src/ui/hud/objectives.ts'
import { carry } from '../support/bot.ts'
import { createTeam } from '../support/team.ts'

const STEP = 1 / 30
const seeds = [1, 2, 3, 4, 5, 6, 7, 8]

function start(size: number, seed = 1) {
  const { sim, team } = createTeam(size, seed, 3)
  sim.monster.arrive = () => undefined
  expect(sim.objectives.launch('delivery')).toBe(true)
  sim.objectives.plan = []
  return { sim, team }
}

const getPlayer = (sim: Simulation, id: string) => sim.players.get(id)!
const getView = (sim: Simulation, id: string): PlayerView => sim.snapshot(id).players.find((player) => player.id === id)!
const getLoad = (sim: Simulation) => sim.snapshot().objective!.sites[0]
const getDesk = (sim: Simulation) => sim.snapshot().objective!.sites[1]

const put = (sim: Simulation, id: string, { floor, x, z }: Body) => {
  getPlayer(sim, id).body = { floor, x, z }
}

function run(sim: Simulation, seconds: number) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds; time += STEP) {
    sim.update(STEP)
    events.push(...sim.drain())
  }
  return events
}

function lift(sim: Simulation, id: string) {
  put(sim, id, getLoad(sim))
  sim.act(id, { type: 'hold', kind: 'objective', site: getLoad(sim).id })
  run(sim, CARRY.liftSeconds + 0.2)
  expect(getView(sim, id).laden).toBe(true)
}

function expectReachable(sim: Simulation, isLeft = true) {
  const load = getLoad(sim)
  const reach = createRegion(START, { doorPenalty: (door) => (sim.world.doorLocked[door] ? Infinity : 0), shutters: sim.world.shutters })
  expect(isLeft ? canRest(load) : isWalkable(load)).toBe(true)
  expect(reach(load)).toBe(true)
  expect(canUse(load, load)).toBe(true)
}

describe('lifting the terminal', () => {
  it('starts somewhere a player can stand beside it, whatever the seed', () => {
    for (let seed = 1; seed <= 30; seed++) for (const size of [1, 3]) expectReachable(start(size, seed).sim, false)
  }, 60_000)

  it('takes both hands: no light, no locker, no throw and a slower pace', () => {
    const { sim } = start(2)
    const player = getPlayer(sim, 'p0')
    player.light = true
    carry(player, ['bottle', 'cava', 'laptop', 'camera', 'uvLamp'])
    lift(sim, 'p0')
    expect(getView(sim, 'p0').light).toBe(false)
    expect(getPace(getView(sim, 'p0'))).toBeCloseTo(CARRY.pace)
    const [locker] = lockers
    const spot = { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.8, z: locker.z + Math.cos(locker.yaw) * 0.8 }
    put(sim, 'p0', spot)
    const forbidden: Action[] = [{ type: 'locker', id: locker.id }, { type: 'throw', yaw: 0, pitch: 0 }, { type: 'cava', yaw: 0 }, { type: 'place', yaw: 0 }, { type: 'snap', yaw: 0 }, { type: 'shine', yaw: 0 }]
    for (const action of forbidden) sim.act('p0', action)
    expect(player).toMatchObject({ status: 'active', bag: ['bottle', 'cava', 'laptop', 'camera', 'uvLamp'] })
    sim.act('p0', { type: 'lower', yaw: 0 })
    expect(getView(sim, 'p0')).toMatchObject({ laden: false, light: true })
    sim.act('p0', { type: 'locker', id: locker.id })
    expect(player.status).toBe('hidden')
  })

  it('cannot be skied across the building, whichever comes first', () => {
    const { sim } = start(2)
    sim.act('p0', { type: 'emote', emote: 'ski' })
    expect(getView(sim, 'p0').emote).toMatchObject({ emote: 'ski' })
    lift(sim, 'p0')
    expect(getView(sim, 'p0').emote).toBeNull()
    sim.act('p0', { type: 'emote', emote: 'sixSeven' })
    sim.act('p0', { type: 'lower', yaw: 0 })
    expect(getView(sim, 'p0').emote).not.toMatchObject({ emote: 'sixSeven' })
  })

  it('lets one player carry it at a time, and anyone pick it up again where it was left', () => {
    const { sim } = start(2)
    lift(sim, 'p0')
    put(sim, 'p1', getLoad(sim))
    sim.act('p1', { type: 'hold', kind: 'objective', site: getLoad(sim).id })
    expect(getPlayer(sim, 'p1').hold).toBeNull()
    put(sim, 'p0', START)
    run(sim, 0.2)
    sim.act('p1', { type: 'lower', yaw: 0 })
    expect(getView(sim, 'p0').laden).toBe(true)
    sim.act('p0', { type: 'lower', yaw: 0 })
    const left = getLoad(sim)
    expect(Math.hypot(left.x - START.x, left.z - START.z)).toBeLessThanOrEqual(CARRY.armLength + 0.01)
    put(sim, 'p0', getDesk(sim))
    run(sim, 3)
    expect(getLoad(sim)).toMatchObject({ x: left.x, z: left.z, state: 'idle', holder: null })
    lift(sim, 'p1')
  })

  it('is only connected by the one who carries it', () => {
    const { sim } = start(2)
    const desk = { type: 'hold', kind: 'objective', site: getDesk(sim).id } as const
    put(sim, 'p1', standAt(getDesk(sim)))
    sim.act('p1', desk)
    expect(getPlayer(sim, 'p1').hold).toBeNull()
    lift(sim, 'p0')
    sim.act('p1', desk)
    expect(getPlayer(sim, 'p1').hold).toBeNull()
    put(sim, 'p0', standAt(getDesk(sim)))
    sim.act('p0', desk)
    const states = run(sim, CARRY.connectSeconds + 0.3).flatMap((event) => (event.type === 'objective' ? [event.state] : []))
    expect(states).toContain('completed')
    expect(getView(sim, 'p0').laden).toBe(false)
  })
})

describe('losing the grip', () => {
  const causes: Record<string, (sim: Simulation) => unknown> = {
    'downed': (sim) => (getPlayer(sim, 'p0').status = 'downed'),
    'dead': (sim) => Object.assign(getPlayer(sim, 'p0'), { status: 'dead', bleed: 30 }),
    'dragged away': (sim) => (getPlayer(sim, 'p0').taken = 'dragged'),
    'caught in a trap': (sim) => (getPlayer(sim, 'p0').held = true),
    'wounded': (sim) => (getPlayer(sim, 'p0').wounded = 30),
    'gone': (sim) => sim.removePlayer('p0'),
    'in space': (sim) => put(sim, 'p0', ARRIVAL),
  }

  it.each(Object.entries(causes))('leaves the terminal within reach when the carrier is %s', (_, strike) => {
    for (const seed of seeds.slice(0, 3)) {
      const { sim } = start(2, seed)
      lift(sim, 'p0')
      put(sim, 'p0', START)
      run(sim, 0.1)
      strike(sim)
      run(sim, 0.1)
      expect(sim.objectives.current!.bearer).toBeNull()
      expect(getLoad(sim)).toMatchObject({ floor: START.floor, x: START.x, z: START.z })
      expectReachable(sim)
    }
  })

  it.each([['the lift', { floor: 1, ...LIFT }], ['a stair', { floor: stairs[0].floor, x: (stairs[0].rect.x0 + stairs[0].rect.x1) / 2, z: (stairs[0].rect.z0 + stairs[0].rect.z1) / 2 }]] as const)('never leaves it in %s', (_, spot) => {
    const { sim } = start(2)
    lift(sim, 'p0')
    put(sim, 'p0', START)
    run(sim, 0.1)
    put(sim, 'p0', spot)
    run(sim, 0.1)
    getPlayer(sim, 'p0').status = 'downed'
    run(sim, 0.1)
    expect(getLoad(sim)).toMatchObject({ floor: START.floor, x: START.x, z: START.z })
  })

  it('keeps it within reach wherever on the way the carrier falls or sets it down', () => {
    for (const seed of seeds) {
      const { sim, team } = start(1, seed)
      for (let stop = 0; stop < 12 && sim.objectives.current; stop++) {
        team.play(3 + stop * 0.7, () => sim.objectives.current === null)
        if (!sim.objectives.current?.bearer) continue
        if (stop % 2) sim.act('p0', { type: 'lower', yaw: stop * 1.3 })
        else {
          getPlayer(sim, 'p0').held = true
          sim.update(STEP)
          getPlayer(sim, 'p0').held = false
        }
        if (sim.objectives.current.bearer) continue
        expectReachable(sim)
      }
    }
  }, 60_000)
})

describe('carrying it on the client', () => {
  it('walks at the pace the server allows, also with the sprint key down', () => {
    const { sim } = start(2)
    lift(sim, 'p0')
    put(sim, 'p0', { floor: 0, x: 20, z: 17 })
    const walker = new Walker({ floor: 0, x: 20, z: 17 })
    walker.place({ floor: 0, x: 20, z: 17 }, Math.PI / 2)
    const world = new World()
    let corrections = 0
    for (let frame = 0; frame < 150; frame++) {
      walker.step(STEP, { forward: 1, strafe: 0, sprint: false, crouch: false }, world, getPace(getView(sim, 'p0')))
      if (sim.applyInput('p0', { ...walker.body, yaw: walker.yaw, pitch: 0, crouched: false, height: 0, light: false })) corrections++
      sim.update(STEP)
    }
    expect(corrections).toBe(0)
    expect(walker.body.x - 20).toBeCloseTo(5 * SPEED.walk * CARRY.pace, 0)
  })

  it('does not let the server accept a sprint', () => {
    const { sim } = start(2)
    lift(sim, 'p0')
    put(sim, 'p0', { floor: 0, x: 20, z: 17 })
    let refused = 0
    for (let frame = 0; frame < 360; frame++) {
      const { body } = getPlayer(sim, 'p0')
      if (sim.applyInput('p0', { ...body, x: body.x + SPEED.sprint * CARRY.pace * STEP, yaw: 0, pitch: 0, crouched: false, height: 0, light: false })) refused++
      sim.update(STEP)
    }
    expect(refused).toBeGreaterThan(20)
  })

  it('sets it down with the throw key', () => {
    const { sim } = start(1)
    lift(sim, 'p0')
    expect(useTool('bottle', getView(sim, 'p0'), { yaw: 1, pitch: 0 })).toEqual({ type: 'lower', yaw: 1 })
    expect(parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'lower', yaw: 1 } }))).toMatchObject({ action: { type: 'lower' } })
    expect(parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'lower' } }))).toBeNull()
  })

  it('guides the carrier to the desk and the others to the carrier', () => {
    const { sim } = start(2)
    const goal = (id: string) => listGoals(sim.snapshot(id), getView(sim, id), []).find(({ kind }) => kind === 'objective')!.places
    for (const id of ['p0', 'p1']) expect(goal(id)).toMatchObject([{ kind: 'load' }])
    lift(sim, 'p0')
    expect(goal('p0')).toMatchObject([{ kind: 'desk' }])
    expect(goal('p1')).toMatchObject([{ kind: 'load', x: getPlayer(sim, 'p0').body.x }])
    const read = (id: string) => describeStep(sim.snapshot(id).objective!, sim.snapshot(id).players, id, null)
    expect(read('p0')).toMatchObject({ icon: 'desk', text: strings.steps.desk.go })
    expect(read('p1')).toMatchObject({ icon: 'flashlight', text: fill(strings.steps.escort, { name: 'P0' }), site: null })
    sim.act('p0', { type: 'lower', yaw: 0 })
    run(sim, 0.1)
    expect(read('p1').text).toBe(strings.steps.covered)
  })

  it('rests in a room with a name', () => {
    const { sim } = start(1)
    const { floor, x, z, room } = getLoad(sim)
    expect(roomAt(floor, x, z)?.id).toBe(room)
  })
})

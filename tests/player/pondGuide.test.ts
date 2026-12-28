import { describe, expect, it } from 'vitest'
import type { PlayerView, Snapshot } from '../../shared/game/state.ts'
import { ENTRY, POND_FLOOR, type WaterPoint, gripSpots, pockets, pondRooms, span, valveSpots } from '../../shared/map/pond.ts'
import { swimmerSpot } from '../../shared/player/swimming.ts'
import { findPondGuide, findPondRescue } from '../../src/game/player/pondGuide.ts'
import { describeWay } from '../../src/ui/hud/task.ts'
import { type PondStage, createCrew, put, skipStages } from '../support/divers.ts'

const [north] = pondRooms
const room = { x: (north.x0 + north.x1) / 2 + 3, y: 15, z: (north.z0 + north.z1) / 2 }
const shaft = { x: ENTRY.x, y: 15, z: ENTRY.z }

function look(stage: PondStage, at: WaterPoint, change: (snapshot: Snapshot, self: PlayerView) => void = () => undefined) {
  const { sim, player } = createCrew(2)
  skipStages(sim, stage)
  put(sim, player, at)
  const snapshot = sim.snapshot('p0')
  const self = snapshot.players.find(({ id }) => id === 'p0')!
  change(snapshot, self)
  return { snapshot, self, guide: findPondGuide(at, snapshot, self)! }
}

const isAt = ({ x, z }: { x: number; z: number }, places: readonly WaterPoint[]) => places.some((place) => Math.hypot(place.x - x, place.z - z) < 0.01)

describe('the guide in the pond', () => {
  it('leads to a closed valve', () => {
    const { guide, snapshot } = look('valves', room)
    expect(guide.kind).toBe('stage')
    expect(isAt(guide.place, snapshot.dive!.valves.map(({ id }) => valveSpots[id]))).toBe(true)
  })

  it('leaves out an open valve', () => {
    const { guide, snapshot } = look('valves', room, ({ dive }) => dive!.valves.slice(1).forEach((valve) => (valve.progress = 1)))
    expect(isAt(guide.place, [valveSpots[snapshot.dive!.valves[0].id]])).toBe(true)
  })

  it('leads to a tight grip, in front of it', () => {
    const { guide, snapshot } = look('grips', shaft)
    const away = snapshot.dive!.grips.map(({ id }) => Math.hypot(gripSpots[id].x - guide.place.x, gripSpots[id].z - guide.place.z))
    expect(Math.min(...away)).toBeCloseTo(4)
  })

  it('leads up when the way is open', () => {
    const { guide } = look('surface', { ...shaft, y: 6 })
    expect(isAt(guide.place, [ENTRY])).toBe(true)
    expect(guide.climb).toBeGreaterThan(10)
  })

  it('leads to air when it runs out, past an empty pocket', () => {
    const full = look('valves', room, (_, self) => (self.air = 0.2)).guide
    expect(full.kind).toBe('air')
    expect(isAt(full.place, [pockets[0]])).toBe(true)
    const empty = look('valves', room, ({ dive }, self) => {
      self.air = 0.2
      dive!.pockets[0] = 0
    }).guide
    expect(empty.kind).toBe('air')
    expect(isAt(empty.place, [pockets[0]])).toBe(false)
  })

  it.each([
    ['below', -0.75, 'downstairs'],
    ['above', 0.75, 'upstairs'],
    ['beside', 0, undefined],
  ] as const)('points at what holds a diver from %s', (_, rise, icon) => {
    const { guide, self } = look('valves', shaft, ({ dive }, diver) => {
      diver.held = true
      Object.assign(dive!.lurker, { ...shaft, x: shaft.x + (rise === 0 ? 0.75 : 0.05), y: shaft.y + rise })
    })
    expect(guide.kind).toBe('grasped')
    expect(describeWay(guide, self).climb?.icon).toBe(icon)
  })
})

describe('the way to a teammate in the pond', () => {
  function call(status: PlayerView['status'], isDiving = true) {
    const { sim, players } = createCrew(3)
    put(sim, players[0], shaft)
    if (isDiving) put(sim, players[1], room)
    else players[1].body = { floor: 1, x: 40, z: 6 }
    players[1].status = status
    return { rescue: findPondRescue(shaft, sim.snapshot('p0'), 'p0'), mate: players[1] }
  }

  it('is shown when they are down', () => {
    const { rescue, mate } = call('downed')
    expect(rescue).toMatchObject({ player: 'p1', place: { floor: POND_FLOOR } })
    expect(rescue!.distance).toBeGreaterThanOrEqual(span(shaft, swimmerSpot(mate)) - 0.01)
  })

  it.each([['active', true], ['dead', true], ['downed', false]] as const)('is not shown when they are %s, in the water: %s', (status, isDiving) => {
    expect(call(status, isDiving).rescue).toBeNull()
  })
})

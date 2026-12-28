import { describe, expect, it } from 'vitest'
import { isOutOfReach } from '../../shared/map/building.ts'
import { createRng } from '../../shared/common/rng.ts'
import { SWIM, VALVE } from '../../shared/game/rules.ts'
import { ENTRY, POCKET, POND_FLOOR, SHAFT, SURFACE, type WaterPoint, bottleSpots, findRoute, gripSpots, isClearWater, pockets, pondRooms, span, swim, valveSpots } from '../../shared/map/pond.ts'

const goals = Object.entries({ pocket: pockets, valve: valveSpots, grip: gripSpots, bottle: bottleSpots, entry: [ENTRY] }).flatMap(([name, spots]) => spots.map(({ x, y, z }) => ({ name, spot: { x, y, z } })))
const STILL = { x: 0, y: 0, z: 0 }
const HURRY = { x: 9, y: 0, z: 0 }

function follow(from: WaterPoint, goal: WaterPoint, limit = 80) {
  let at = from
  let time = 0
  for (; time < limit && span(at, goal) > 1.2; time += 0.1) {
    const [next] = findRoute(at, goal)
    const away = span(at, next) || 1
    const share = Math.min(away, SWIM.cruise * 0.1) / away
    at = swim(at, { x: (next.x - at.x) * share, y: (next.y - at.y) * share, z: (next.z - at.z) * share }, SWIM.radius)
  }
  return time
}

describe('the pond', () => {
  it('leads from anywhere to every place in it', () => {
    const rng = createRng(4)
    const drift = () => (rng() - 0.5) * 12
    for (let round = 0; round < 400; round++) {
      const { spot, name } = goals[Math.floor(rng() * goals.length)]
      const start = goals[Math.floor(rng() * goals.length)].spot
      const from = swim(start, { x: drift(), y: drift(), z: drift() }, SWIM.radius)
      expect(follow(from, spot), `${name} from ${JSON.stringify(from)}`).toBeLessThan(45)
    }
  })

  it.each([HURRY, { x: -90, y: 0, z: 3 }, { x: 0, y: 0, z: 200 }, { x: 40, y: -60, z: 40 }, { x: 0, y: 99, z: 0 }])('keeps a swimmer inside its walls: %o', (by) => {
    for (const { spot } of goals) {
      const from = swim(spot, STILL, SWIM.radius)
      const at = swim(from, by, SWIM.radius)
      expect(swim(at, STILL, SWIM.radius)).toEqual(at)
      expect(at.y).toBeLessThanOrEqual(SURFACE + 1)
    }
  })

  it.each(valveSpots.map((valve, id) => ({ id, ...valve })))('lets nobody swim into valve $id', ({ yaw, ...valve }) => {
    const front = { x: valve.x + Math.sin(yaw) * 2, y: valve.y, z: valve.z + Math.cos(yaw) * 2 }
    for (const from of [front, { ...front, y: valve.y + 1.2 }, { ...front, y: valve.y - 1.2 }]) {
      const at = swim(from, { x: valve.x - from.x, y: valve.y - from.y, z: valve.z - from.z }, SWIM.radius)
      expect(span(at, valve)).toBeGreaterThan(0.75)
      expect(span(at, valve)).toBeLessThan(VALVE.reach)
    }
  })

  it('has walls that block sight and doorways that do not', () => {
    const [north] = pondRooms
    const inside = { x: (north.x0 + north.x1) / 2, y: 15, z: (north.z0 + north.z1) / 2 }
    const middle = { x: (SHAFT.x0 + SHAFT.x1) / 2, y: 15, z: (SHAFT.z0 + SHAFT.z1) / 2 }
    expect(isClearWater(inside, middle)).toBe(true)
    expect(isClearWater({ ...inside, x: north.x0 + 0.5 }, { ...middle, x: SHAFT.x0 + 0.5 })).toBe(false)
  })

  it('has air that can be reached under every ceiling', () => {
    for (const pocket of pockets) {
      const at = swim({ ...pocket, y: pocket.y - 3 }, { x: 0, y: 9, z: 0 }, SWIM.radius)
      expect(pocket.y - at.y).toBeLessThan(POCKET.depth)
    }
  })

  it('is out of reach of whatever walks in the building', () => {
    expect(isOutOfReach({ floor: POND_FLOOR, x: ENTRY.x, z: ENTRY.z })).toBe(true)
  })
})

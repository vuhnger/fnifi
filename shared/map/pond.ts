import { clamp, closest } from '../common/math.ts'
import type { Floor } from './shapes.ts'

export type WaterPoint = { x: number; y: number; z: number }
export type Volume = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
type Portal = WaterPoint & { sides: readonly [number, number] }

export const POND_FLOOR = 50
export const POND_CENTER = { x: 230, z: 230 }
export const POND_EDGE = { floor: -1, x: 117.7, z: -6.9 }
export const SURFACE = 24
export const SHAFT_HALF = 8
const HEADROOM = 0.45
const STEP = 0.35
const CLEARANCE = 0.3
const STILL: WaterPoint = { x: 0, y: 0, z: 0 }

const volume = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Volume => ({ x0: POND_CENTER.x + x0, x1: POND_CENTER.x + x1, y0, y1, z0: POND_CENTER.z + z0, z1: POND_CENTER.z + z1 })
const spot = (x: number, y: number, z: number): WaterPoint => ({ x: POND_CENTER.x + x, y, z: POND_CENTER.z + z })
const opposite = ({ x0, x1, y0, y1, z0, z1 }: Volume): Volume => ({ x0: 2 * POND_CENTER.x - x1, x1: 2 * POND_CENTER.x - x0, y0, y1, z0: 2 * POND_CENTER.z - z1, z1: 2 * POND_CENTER.z - z0 })
const both = (halves: Volume[]) => [...halves, ...halves.map(opposite)]

const PIT = volume(-5, 5, 0, 4.5, -5, 5)
export const SHAFT = volume(-SHAFT_HALF, SHAFT_HALF, 3, SURFACE + HEADROOM, -SHAFT_HALF, SHAFT_HALF)
export const pondRooms = both([volume(-6, 6, 13, 17, -20.6, -8.6), volume(8.6, 20.6, 6, 10, -6, 6)])
const pondStairs = both([volume(9.5, 14.5, 6, 17, -18, -13)])
export const pondDoorways = both([
  volume(-1.6, 1.6, 13.4, 16.4, -9.8, -6.8),
  volume(6.8, 9.8, 6.4, 9.4, -1.6, 1.6),
  volume(4.8, 10.7, 13.4, 16.4, -16.5, -14.5),
  volume(11, 13, 6.4, 9.4, -14.2, -4.8),
])
export const pondVolumes: readonly Volume[] = [SHAFT, PIT, ...pondRooms, ...pondStairs, ...pondDoorways]

export const TABLE = { width: 1.9, depth: 0.85, height: 0.74 }
export const pondTables = pondRooms.flatMap(({ x0, x1, y1, z0, z1 }) => [0.24, 0.76].flatMap((along) => [0.3, 0.7].map((aside): WaterPoint => ({ x: x0 + (x1 - x0) * along, y: y1, z: z0 + (z1 - z0) * aside }))))

const middle = ({ x0, x1, z0, z1 }: Volume) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 })
export const POCKET = { half: 1.5, depth: 0.95 }
export const pockets: readonly WaterPoint[] = [...pondRooms, ...pondStairs].map((room) => ({ ...middle(room), y: room.y1 }))

export const valveSpots: readonly (WaterPoint & { yaw: number })[] = [
  { ...spot(0, 15, -20.5), yaw: 0 },
  { ...spot(0, 15, 20.5), yaw: Math.PI },
  { ...spot(20.5, 8, 0), yaw: -Math.PI / 2 },
  { ...spot(-20.5, 8, 0), yaw: Math.PI / 2 },
  { ...spot(14.4, 8.4, -15.5), yaw: -Math.PI / 2 },
  { ...spot(-14.4, 8.4, 15.5), yaw: Math.PI / 2 },
]

const boxAround = ({ x, z }: WaterPoint, y0: number, y1: number, width: number, depth: number): Volume => ({ x0: x - width / 2, x1: x + width / 2, y0, y1, z0: z - depth / 2, z1: z + depth / 2 })
const VALVE_HALF = 0.45
const obstacles: readonly Volume[] = [
  ...pondTables.map((table) => boxAround(table, table.y - TABLE.height, table.y, TABLE.width, TABLE.depth)),
  ...valveSpots.map((valve) => boxAround(valve, valve.y - VALVE_HALF, valve.y + VALVE_HALF, VALVE_HALF * 2, VALVE_HALF * 2)),
]

const GRIP_ASIDE = 4.6
const gripsAt = (y: number) => [1, -1].flatMap((side) => [
  { ...spot(-GRIP_ASIDE * side, y, -SHAFT_HALF), yaw: 0 },
  { ...spot(GRIP_ASIDE * side, y, SHAFT_HALF), yaw: Math.PI },
  { ...spot(SHAFT_HALF, y, -GRIP_ASIDE * side), yaw: -Math.PI / 2 },
  { ...spot(-SHAFT_HALF, y, GRIP_ASIDE * side), yaw: Math.PI / 2 },
])
export const gripSpots: readonly (WaterPoint & { yaw: number })[] = [...gripsAt(11.6), ...gripsAt(19)]

export const bottleSpots: readonly (WaterPoint & { floor: Floor })[] = [...pondRooms, ...pondStairs].flatMap(({ x0, x1, y0, z0, z1 }) => [{ floor: POND_FLOOR, x: x0 + 1.1, y: y0 + 0.05, z: z0 + 1.3 }, { floor: POND_FLOOR, x: x1 - 1.2, y: y0 + 0.05, z: z1 - 1.1 }])
export const LAIR = spot(0, 1.6, 0)
export const ENTRY = { ...spot(0, SURFACE - 1.2, 6), yaw: Math.PI }

export const isInPond = ({ floor }: { floor: Floor }) => floor === POND_FLOOR
export const span = (a: WaterPoint, b: WaterPoint) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

const contains = ({ x0, x1, y0, y1, z0, z1 }: Volume, { x, y, z }: WaterPoint, margin = 0) =>
  x >= x0 + margin && x <= x1 - margin && y >= y0 + margin && y <= y1 - margin && z >= z0 + margin && z <= z1 - margin
const isWater = (point: WaterPoint, radius: number) => pondVolumes.some((each) => contains(each, point, radius)) && !obstacles.some((each) => contains(each, point, -radius))

const clampInto = ({ x0, x1, y0, y1, z0, z1 }: Volume, { x, y, z }: WaterPoint, radius: number): WaterPoint => ({
  x: clamp(x, x0 + radius, x1 - radius),
  y: clamp(y, y0 + radius, y1 - radius),
  z: clamp(z, z0 + radius, z1 - radius),
})

function pushFrom({ x0, x1, y0, y1, z0, z1 }: Volume, point: WaterPoint, radius: number) {
  if (point.x <= x0 - radius || point.x >= x1 + radius || point.z <= z0 - radius || point.z >= z1 + radius || point.y <= y0 - radius || point.y >= y1 + radius) return
  const exits: WaterPoint[] = [
    { ...point, x: x0 - radius },
    { ...point, x: x1 + radius },
    { ...point, z: z0 - radius },
    { ...point, z: z1 + radius },
    { ...point, y: y0 - radius },
    { ...point, y: y1 + radius },
  ].filter((exit) => pondVolumes.some((each) => contains(each, exit, radius)))
  Object.assign(point, closest(exits, (exit) => span(exit, point)))
}

function keepInWater(point: WaterPoint, radius: number) {
  Object.assign(point, closest(pondVolumes.map((each) => clampInto(each, point, radius)), (allowed) => span(allowed, point)))
  for (const obstacle of obstacles) pushFrom(obstacle, point, radius)
}

export function swim(from: WaterPoint, by: WaterPoint, radius: number): WaterPoint {
  const steps = Math.max(1, Math.ceil(Math.hypot(by.x, by.y, by.z) / 0.15))
  const point = { ...from }
  for (let step = 0; step < steps; step++) {
    point.x += by.x / steps
    point.y += by.y / steps
    point.z += by.z / steps
    keepInWater(point, radius)
  }
  return point
}

const towards = (a: WaterPoint, b: WaterPoint, share: number): WaterPoint => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, z: a.z + (b.z - a.z) * share })

export function isClearWater(a: WaterPoint, b: WaterPoint, radius = 0) {
  const steps = Math.ceil(span(a, b) / STEP)
  for (let step = 1; step < steps; step++) if (!isWater(towards(a, b, step / steps), radius)) return false
  return true
}

export function moveTowards(from: WaterPoint, to: WaterPoint, reach: number): WaterPoint {
  const away = span(from, to)
  return away <= reach ? { x: to.x, y: to.y, z: to.z } : towards(from, to, reach / away)
}

function portalBetween(a: Volume, b: Volume, sides: [number, number]): Portal[] {
  const [x0, x1] = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)]
  const [y0, y1] = [Math.max(a.y0, b.y0), Math.min(a.y1, b.y1)]
  const [z0, z1] = [Math.max(a.z0, b.z0), Math.min(a.z1, b.z1)]
  return x0 < x1 && y0 < y1 && z0 < z1 ? [{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, sides }] : []
}
const portals = pondVolumes.flatMap((a, i) => pondVolumes.slice(i + 1).flatMap((b, j) => portalBetween(a, b, [i, i + 1 + j])))

const volumesAt = (point: WaterPoint) => {
  const inside = pondVolumes.flatMap((each, index) => (contains(each, point, CLEARANCE) ? [index] : []))
  return inside.length > 0 ? inside : [pondVolumes.indexOf(closest(pondVolumes, (each) => span(clampInto(each, point, CLEARANCE), point))!)]
}

export function findRoute(from: WaterPoint, to: WaterPoint): WaterPoint[] {
  const goal = swim(to, STILL, CLEARANCE)
  if (isClearWater(from, goal, CLEARANCE)) return [to]
  const [starts, ends] = [volumesAt(from), volumesAt(goal)]
  if (starts.some((index) => ends.includes(index))) return [to]
  const costs = portals.map(({ sides, ...place }) => (sides.some((side) => starts.includes(side)) ? span(from, place) : Infinity))
  const previous = portals.map(() => -1)
  const open = new Set(portals.keys())
  while (open.size > 0) {
    const [first, ...others] = open
    const next = others.reduce((best, index) => (costs[index] < costs[best] ? index : best), first)
    open.delete(next)
    for (const index of open) {
      if (!portals[index].sides.some((side) => portals[next].sides.includes(side))) continue
      const cost = costs[next] + span(portals[next], portals[index])
      if (cost < costs[index]) [costs[index], previous[index]] = [cost, next]
    }
  }
  const last = portals.reduce((best, { sides, ...place }, index) => {
    const cost = sides.some((side) => ends.includes(side)) ? costs[index] + span(place, to) : Infinity
    return cost < best.cost ? { cost, index } : best
  }, { cost: Infinity, index: -1 })
  const route = [to]
  for (let index = last.index; index >= 0; index = previous[index]) route.unshift({ x: portals[index].x, y: portals[index].y, z: portals[index].z })
  return route
}

export const routeLength = (from: WaterPoint, route: readonly WaterPoint[]) => route.reduce((sum, place, index) => sum + span(index > 0 ? route[index - 1] : from, place), 0)

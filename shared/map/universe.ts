import { clamp, distance } from '../common/math.ts'
import type { Floor } from './shapes.ts'

type Point = { x: number; z: number }

export const planetNames = ['mars', 'europa', 'saturn', 'earth'] as const
export type PlanetName = (typeof planetNames)[number]
export type Planet = Point & { name: PlanetName }

export const SPACE_FLOOR = 100
export const HUB = { floor: SPACE_FLOOR, x: 60, z: 230, radius: 4 }
export const PLANET_RADIUS = 18
export const CAP_RADIUS = 11
export const CAP_BASE = Math.sqrt(PLANET_RADIUS ** 2 - CAP_RADIUS ** 2)
export const BRIDGE_HALF_WIDTH = 1.1
const PLANET_DISTANCE = 32
const STATION_RADIUS = 0.42

export const GATE = { floor: 0, x: 24.1, z: 7.98 }
export const GATE_FRONT = { floor: GATE.floor, x: GATE.x, z: GATE.z + 1.1 }
export const SPACE_GATE = { floor: SPACE_FLOOR, x: HUB.x, z: HUB.z + 2.9 }
export const ARRIVAL = { floor: SPACE_FLOOR, x: HUB.x, z: HUB.z + 1.4 }

export const planets: Planet[] = planetNames.map((name, index) => {
  const angle = (index + 0.5) * (Math.PI / 2)
  return { name, x: HUB.x + Math.cos(angle) * PLANET_DISTANCE, z: HUB.z - Math.sin(angle) * PLANET_DISTANCE }
})

export const bridges: { from: Point; to: Point }[] = planets.flatMap((planet, index) => [
  { from: HUB, to: planet },
  { from: planet, to: planets[(index + 1) % planets.length] },
])

export const isInSpace = ({ floor }: { floor: Floor }) => floor === SPACE_FLOOR

export function spaceHeightAt(point: Point) {
  const away = Math.min(...planets.map((planet) => distance(planet, point)))
  return away < CAP_RADIUS ? Math.sqrt(PLANET_RADIUS ** 2 - away ** 2) - CAP_BASE : 0
}

function pullTowards(anchor: Point, point: Point, reach: number): Point {
  const away = distance(anchor, point)
  const share = away > reach ? reach / away : 1
  return { x: anchor.x + (point.x - anchor.x) * share, z: anchor.z + (point.z - anchor.z) * share }
}

function nearestOn({ from, to }: (typeof bridges)[number], point: Point): Point {
  const [dx, dz] = [to.x - from.x, to.z - from.z]
  const share = clamp(((point.x - from.x) * dx + (point.z - from.z) * dz) / (dx * dx + dz * dz), 0, 1)
  return { x: from.x + dx * share, z: from.z + dz * share }
}

export function keepInSpace(point: Point, radius: number) {
  const allowed = [
    pullTowards(HUB, point, HUB.radius - radius),
    ...planets.map((planet) => pullTowards(planet, point, CAP_RADIUS - radius)),
    ...bridges.map((bridge) => pullTowards(nearestOn(bridge, point), point, BRIDGE_HALF_WIDTH - radius)),
  ]
  Object.assign(point, allowed.reduce((best, spot) => (distance(spot, point) < distance(best, point) ? spot : best)))
  for (const station of planets) {
    const away = distance(station, point)
    const reach = STATION_RADIUS + radius
    if (away >= reach) continue
    const angle = away > 0 ? Math.atan2(point.x - station.x, point.z - station.z) : 0
    Object.assign(point, { x: station.x + Math.sin(angle) * reach, z: station.z + Math.cos(angle) * reach })
  }
}

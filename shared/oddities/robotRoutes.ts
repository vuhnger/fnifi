import { type Floor, type Rect, type Room, roomAt, rooms } from '../map/building.ts'
import { distance } from '../common/math.ts'
import { type PathCost, isWalkable, walkableLine } from '../map/grid.ts'
import { distancesFrom, findPath } from '../map/nav.ts'
import { type Rng, pick } from '../common/rng.ts'
import { type Body, type Point, type Shutter, crosses } from '../map/world.ts'

const ROBOT_FLOORS = new Set<Room['kind']>(['corridor', 'lounge', 'canteen', 'wardrobe'])

function lattice({ x0, z0, x1, z1 }: Rect, floor: Floor): Body[] {
  const columns = Math.max(0, Math.floor((x1 - x0) / 2))
  const rows = Math.max(0, Math.floor((z1 - z0) / 1.2))
  return Array.from({ length: columns * rows }, (_, index) => ({ floor, x: x0 + 1 + (index % columns) * 2, z: z0 + 0.8 + Math.floor(index / columns) * 1.2 }))
}

export const aisles = rooms
  .filter((room) => ROBOT_FLOORS.has(room.kind))
  .flatMap((room) => room.rects.flatMap((rect) => lattice(rect, room.floor)))
  .filter((body) => isWalkable(body) && ROBOT_FLOORS.has(roomAt(body.floor, body.x, body.z)?.kind ?? 'void'))

const rolling: PathCost = { doorPenalty: () => Infinity, stairs: false }

const connected = aisles.reduce<Body[][]>((groups, body) => {
  if (groups.some((group) => group.includes(body))) return groups
  const distances = distancesFrom(body, rolling)
  return [...groups, aisles.filter((other) => other.floor === body.floor && distances.to(other) < Infinity)]
}, [])

function aislesReachableFrom(from: Body): Body[] {
  const nearest = (group: Body[]) => Math.min(...group.filter((body) => body.floor === from.floor && distance(body, from) < 6 && walkableLine(from.floor, from, body)).map((body) => distance(body, from)))
  return connected.reduce<{ group: Body[]; away: number }>((best, group) => {
    const away = nearest(group)
    return away < best.away ? { group, away } : best
  }, { group: [], away: Infinity }).group
}

function isClearRun(floor: Floor, a: Point, b: Point) {
  if (!walkableLine(floor, a, b)) return false
  const steps = Math.ceil(distance(a, b) / 0.05)
  const side = { x: (b.z - a.z) / (steps || 1), z: (a.x - b.x) / (steps || 1) }
  for (let step = 1; step < steps; step++) {
    const x = a.x + ((b.x - a.x) * step) / steps
    const z = a.z + ((b.z - a.z) * step) / steps
    if (![-2, 0, 2].every((offset) => isWalkable({ floor, x: x + side.x * offset, z: z + side.z * offset }))) return false
  }
  return true
}

export const isShuttered = (shutters: readonly Shutter[], floor: Floor, a: Point, b: Point) => shutters.some((shutter) => shutter.floor === floor && crosses(a, b, shutter))

function routeBetween(from: Body, to: Body, shutters: readonly Shutter[]): Body[] | null {
  const cells = findPath(from, to, { ...rolling, shutters })
  if (!cells || cells.length < 4 || cells.some((cell) => cell.floor !== from.floor)) return null
  const route: Body[] = []
  let anchor: Body = from
  for (let index = 1; index < cells.length; index++) {
    if (isClearRun(from.floor, anchor, cells[index]) && !isShuttered(shutters, from.floor, anchor, cells[index])) continue
    anchor = cells[index - 1]
    route.push(anchor)
  }
  route.push(cells[cells.length - 1])
  return route
}

export function planRobotRoute(rng: Rng, shutters: readonly Shutter[], from: Body, near: Body | null): Body[] | null {
  const reachable = aislesReachableFrom(from).filter((body) => distance(body, from) > 7 && distance(body, from) < 34)
  if (reachable.length === 0) return null
  const options = Array.from({ length: 8 }, () => pick(rng, reachable))
  if (near) options.sort((a, b) => Math.abs(distance(a, near) - 7) - Math.abs(distance(b, near) - 7))
  return routeBetween(from, options[0], shutters)
}

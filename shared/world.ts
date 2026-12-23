import { type Door, type Floor, type Rect, type Wall, WALL_THICKNESS, bounds, doors, floorAt, floors, roomAt, rooms, walls } from './building.ts'
import { type Prop, props } from './furniture.ts'

export type Segment = { x1: number; z1: number; x2: number; z2: number }
export type Shutter = Segment & { floor: Floor }
export type Point = { x: number; z: number }

const CELL = 4
const OPAQUE = new Set(['plaster', 'window'])

type Bucket = { walls: Wall[]; props: Prop[] }

const columns = Math.ceil((bounds.x1 - bounds.x0) / CELL) + 1
const rows = Math.ceil((bounds.z1 - bounds.z0) / CELL) + 1
const buckets = new Map<number, Bucket>()
const bucketKey = (floor: Floor, i: number, j: number) => ((floor - floors[0]) * rows + j) * columns + i

function eachBucket(floor: Floor, x0: number, z0: number, x1: number, z1: number, visit: (bucket: Bucket) => void) {
  const fromX = Math.floor((x0 - bounds.x0) / CELL)
  const toX = Math.floor((x1 - bounds.x0) / CELL)
  const fromZ = Math.floor((z0 - bounds.z0) / CELL)
  const toZ = Math.floor((z1 - bounds.z0) / CELL)
  for (let j = fromZ; j <= toZ; j++) for (let i = fromX; i <= toX; i++) visit(bucketAt(bucketKey(floor, i, j)))
}

function bucketAt(key: number) {
  const existing = buckets.get(key)
  if (existing) return existing
  const created: Bucket = { walls: [], props: [] }
  buckets.set(key, created)
  return created
}

for (const wall of walls) {
  eachBucket(wall.floor, Math.min(wall.x1, wall.x2) - 1, Math.min(wall.z1, wall.z2) - 1, Math.max(wall.x1, wall.x2) + 1, Math.max(wall.z1, wall.z2) + 1, (bucket) => bucket.walls.push(wall))
}
for (const prop of props) {
  const area = prop.collider
  if (area) eachBucket(prop.floor, area.x0 - 1, area.z0 - 1, area.x1 + 1, area.z1 + 1, (bucket) => bucket.props.push(prop))
}

const doorSegment = (door: Door): Segment =>
  door.alongX
    ? { x1: door.x - door.width / 2, z1: door.z, x2: door.x + door.width / 2, z2: door.z }
    : { x1: door.x, z1: door.z - door.width / 2, x2: door.x, z2: door.z + door.width / 2 }

const doorSegments = doors.map(doorSegment)

function doorSeeThrough(door: Door) {
  return door.double
}

function pushFromSegment(point: Point, segment: Segment, radius: number) {
  const dx = segment.x2 - segment.x1
  const dz = segment.z2 - segment.z1
  const length = dx * dx + dz * dz
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - segment.x1) * dx + (point.z - segment.z1) * dz) / length))
  const offsetX = point.x - (segment.x1 + dx * t)
  const offsetZ = point.z - (segment.z1 + dz * t)
  const distance = Math.hypot(offsetX, offsetZ)
  if (distance >= radius) return
  if (distance < 1e-6) {
    const scale = radius / Math.sqrt(length || 1)
    point.x += -dz * scale
    point.z += dx * scale
    return
  }
  point.x += (offsetX / distance) * (radius - distance)
  point.z += (offsetZ / distance) * (radius - distance)
}

function pushFromRect(point: Point, area: Rect, radius: number) {
  const nearestX = Math.max(area.x0, Math.min(area.x1, point.x))
  const nearestZ = Math.max(area.z0, Math.min(area.z1, point.z))
  const dx = point.x - nearestX
  const dz = point.z - nearestZ
  const distance = Math.hypot(dx, dz)
  if (distance >= radius) return
  if (distance > 1e-6) {
    point.x += (dx / distance) * (radius - distance)
    point.z += (dz / distance) * (radius - distance)
    return
  }
  const exits = [
    [area.x0 - radius - point.x, 0],
    [area.x1 + radius - point.x, 0],
    [0, area.z0 - radius - point.z],
    [0, area.z1 + radius - point.z],
  ]
  const [exitX, exitZ] = exits.reduce((best, exit) => (Math.abs(exit[0] + exit[1]) < Math.abs(best[0] + best[1]) ? exit : best))
  point.x += exitX
  point.z += exitZ
}

export type Body = { floor: Floor; x: number; z: number }

export class World {
  readonly doorOpen: boolean[] = doors.map(() => false)
  readonly doorLocked: boolean[] = doors.map(() => false)
  shutters: readonly Shutter[] = []

  sync({ doors: open, locked, shutters }: { doors: readonly boolean[]; locked: readonly boolean[]; shutters: readonly Shutter[] }) {
    for (let i = 0; i < doors.length; i++) {
      this.doorOpen[i] = open[i]
      this.doorLocked[i] = locked[i]
    }
    this.shutters = shutters
  }

  barred(a: Body, b: Body) {
    if (a.floor !== b.floor) return false
    return (
      this.shutters.some((shutter) => shutter.floor === a.floor && crosses(a, b, shutter)) ||
      doorSegments.some((segment, i) => this.doorLocked[i] && doors[i].floor === a.floor && crosses(a, b, segment))
    )
  }

  private resolve(floor: Floor, point: Point, radius: number) {
    const near = buckets.get(bucketKey(floor, Math.floor((point.x - bounds.x0) / CELL), Math.floor((point.z - bounds.z0) / CELL)))
    if (near) {
      for (const prop of near.props) pushFromRect(point, prop.collider!, radius)
      for (const wall of near.walls) pushFromSegment(point, wall, radius + WALL_THICKNESS / 2)
    }
    for (let i = 0; i < doors.length; i++) {
      if (this.doorOpen[i] || doors[i].floor !== floor) continue
      if (Math.abs(doors[i].x - point.x) < 3 && Math.abs(doors[i].z - point.z) < 3) pushFromSegment(point, doorSegments[i], radius + 0.04)
    }
    for (const shutter of this.shutters) if (shutter.floor === floor) pushFromSegment(point, shutter, radius + 0.04)
  }

  move(body: Body, dx: number, dz: number, radius: number): Body {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12))
    const point = { x: body.x, z: body.z }
    let floor = body.floor
    for (let step = 0; step < steps; step++) {
      point.x += dx / steps
      point.z += dz / steps
      for (let pass = 0; pass < 3; pass++) this.resolve(floor, point, radius)
      floor = floorAt(floor, point.x, point.z)
    }
    return { floor, x: point.x, z: point.z }
  }

  clear(floor: Floor, a: Point, b: Point, eyeHeight: number): boolean {
    const x0 = Math.min(a.x, b.x)
    const x1 = Math.max(a.x, b.x)
    const z0 = Math.min(a.z, b.z)
    const z1 = Math.max(a.z, b.z)
    for (const wall of walls) {
      if (wall.floor !== floor || !OPAQUE.has(wall.kind)) continue
      if (Math.max(wall.x1, wall.x2) < x0 || Math.min(wall.x1, wall.x2) > x1 || Math.max(wall.z1, wall.z2) < z0 || Math.min(wall.z1, wall.z2) > z1) continue
      if (crosses(a, b, wall)) return false
    }
    for (let i = 0; i < doors.length; i++) {
      if (doors[i].floor === floor && !this.doorOpen[i] && !doorSeeThrough(doors[i]) && crosses(a, b, doorSegments[i])) return false
    }
    if (this.shutters.some((shutter) => shutter.floor === floor && crosses(a, b, shutter))) return false
    for (const prop of props) {
      const area = prop.collider
      if (!area || prop.floor !== floor || prop.height < eyeHeight) continue
      if (area.x1 < x0 || area.x0 > x1 || area.z1 < z0 || area.z0 > z1) continue
      if (crossesRect(a, b, area)) return false
    }
    return true
  }

  reach(floor: Floor, from: Point, angle: number, distance: number): Point {
    let current: Body = { floor, ...from }
    const dx = Math.sin(angle)
    const dz = Math.cos(angle)
    for (let travelled = 0; travelled < distance; travelled += 0.1) {
      const x = current.x + dx * 0.1
      const z = current.z + dz * 0.1
      const next = this.move(current, dx * 0.1, dz * 0.1, 0.08)
      if (Math.hypot(next.x - x, next.z - z) > 0.02 || next.floor !== floor) break
      current = next
    }
    return { x: current.x, z: current.z }
  }
}

export function crosses(a: Point, b: Point, wall: Segment): boolean {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px)
  const d1 = side(wall.x1, wall.z1, wall.x2, wall.z2, a.x, a.z)
  const d2 = side(wall.x1, wall.z1, wall.x2, wall.z2, b.x, b.z)
  const d3 = side(a.x, a.z, b.x, b.z, wall.x1, wall.z1)
  const d4 = side(a.x, a.z, b.x, b.z, wall.x2, wall.z2)
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0
}

function crossesRect(a: Point, b: Point, area: Rect) {
  return (
    crosses(a, b, { x1: area.x0, z1: area.z0, x2: area.x1, z2: area.z1 }) || crosses(a, b, { x1: area.x0, z1: area.z1, x2: area.x1, z2: area.z0 })
  )
}

const rideable = new Set(rooms.filter((entry) => ['corridor', 'canteen'].includes(entry.kind)).map((entry) => `${entry.floor}${entry.id}`))
export const canRide = (body: Body) => rideable.has(`${body.floor}${roomAt(body.floor, body.x, body.z)?.id}`)

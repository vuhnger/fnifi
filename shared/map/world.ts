import { type Floor, type Opening, type Rect, type Wall, FLOOR_HEIGHT, WALL_THICKNESS, bounds, floorAt, floors, heightAt, passages, roomAt, rooms, walls } from './building.ts'
import { type Prop, props } from './furniture/furniture.ts'
import { type Point, clamp, distance } from '../common/math.ts'
import { JUMP_HEIGHT, LEDGE, LENIENT_RADIUS } from '../game/rules.ts'
import { isInSpace, keepInSpace } from './universe.ts'

type Segment = { x1: number; z1: number; x2: number; z2: number }
export type Shutter = Segment & { floor: Floor }
export type { Point }

const CELL = 4
const REACH = 1
const TOE = 0.05
const SLACK = 0.005
const OPAQUE = new Set(['plaster', 'window'])
const LOW = new Set(['rail', 'counter'])

type Bucket = { walls: Wall[]; props: Prop[]; steps: { area: Rect; top: number }[]; openings: Opening[] }

const columns = Math.ceil((bounds.x1 - bounds.x0) / CELL) + 1
const rows = Math.ceil((bounds.z1 - bounds.z0) / CELL) + 1
const buckets = new Map<number, Bucket>()
const bucketKey = (floor: Floor, i: number, j: number) => ((floor - floors[0]) * rows + j) * columns + i

function eachBucket(floor: Floor, { x0, z0, x1, z1 }: Rect, visit: (bucket: Bucket) => void) {
  const fromX = Math.floor((x0 - REACH - bounds.x0) / CELL)
  const toX = Math.floor((x1 + REACH - bounds.x0) / CELL)
  const fromZ = Math.floor((z0 - REACH - bounds.z0) / CELL)
  const toZ = Math.floor((z1 + REACH - bounds.z0) / CELL)
  for (let j = fromZ; j <= toZ; j++) for (let i = fromX; i <= toX; i++) visit(bucketAt(bucketKey(floor, i, j)))
}

function bucketAt(key: number) {
  const existing = buckets.get(key)
  if (existing) return existing
  const created: Bucket = { walls: [], props: [], steps: [], openings: [] }
  buckets.set(key, created)
  return created
}

const areaOf = ({ x1, z1, x2, z2 }: Segment): Rect => ({ x0: Math.min(x1, x2), z0: Math.min(z1, z2), x1: Math.max(x1, x2), z1: Math.max(z1, z2) })
const touches = (a: Rect, b: Rect) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.z0 <= b.z1 && a.z1 >= b.z0

const opaqueWalls = walls.filter((wall) => OPAQUE.has(wall.kind)).map((wall) => ({ wall, area: areaOf(wall) }))
const highWalls = walls.filter((wall) => !LOW.has(wall.kind))
const obstacles = props.flatMap((prop) => (prop.collider ? [{ prop, area: prop.collider }] : []))

for (const wall of walls) eachBucket(wall.floor, areaOf(wall), (bucket) => bucket.walls.push(wall))
for (const { prop, area } of obstacles) eachBucket(prop.floor, area, (bucket) => bucket.props.push(prop))

const doorSegment = (door: Opening): Segment =>
  door.alongX
    ? { x1: door.x - door.width / 2, z1: door.z, x2: door.x + door.width / 2, z2: door.z }
    : { x1: door.x, z1: door.z - door.width / 2, x2: door.x, z2: door.z + door.width / 2 }

const doorSegments = passages.map(doorSegment)
for (const passage of passages) eachBucket(passage.floor, areaOf(doorSegment(passage)), (bucket) => bucket.openings.push(passage))
const passagesOn = new Map(floors.map((floor) => [floor, passages.flatMap((passage, i) => (passage.floor === floor ? [i] : []))]))
const isGlazed = passages.map((passage) => 'kind' in passage && passage.kind === 'double')

function pushFromSegment(point: Point, segment: Segment, radius: number) {
  const dx = segment.x2 - segment.x1
  const dz = segment.z2 - segment.z1
  const length = dx * dx + dz * dz
  const t = length === 0 ? 0 : clamp(((point.x - segment.x1) * dx + (point.z - segment.z1) * dz) / length, 0, 1)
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
  const nearestX = clamp(point.x, area.x0, area.x1)
  const nearestZ = clamp(point.z, area.z0, area.z1)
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
export const gap = (a: Body, b: Body) => (a.floor === b.floor ? distance(a, b) : Infinity)

export const isClimbable = ({ height }: Prop) => height > 0 && height <= JUMP_HEIGHT
export const topOf = ({ floor, x, z, height }: Prop) => heightAt(floor, x, z) + height
for (const { prop, area } of obstacles) if (isClimbable(prop)) eachBucket(prop.floor, area, (bucket) => bucket.steps.push({ area, top: topOf(prop) }))

export function groundAt(floor: Floor, x: number, z: number) {
  let ground = heightAt(floor, x, z)
  for (const { area, top } of nearbyOf(floor, x, z)?.steps ?? []) {
    if (Math.hypot(x - clamp(x, area.x0, area.x1), z - clamp(z, area.z0, area.z1)) < LENIENT_RADIUS) ground = Math.max(ground, top)
  }
  return ground
}

export const nearbyOf = (floor: Floor, x: number, z: number) => buckets.get(bucketKey(floor, Math.floor((x - bounds.x0) / CELL), Math.floor((z - bounds.z0) / CELL)))
export const isUnder = ({ collider }: Prop, { x, z }: Point) => !!collider && x >= collider.x0 && x <= collider.x1 && z >= collider.z0 && z <= collider.z1

export const isBeside = (a: Body, b: Body, reach: number) =>
  distance(a, b) <= reach && Math.abs(heightAt(a.floor, a.x, a.z) - heightAt(b.floor, b.x, b.z)) < FLOOR_HEIGHT / 2

function pushFromFixed(floor: Floor, point: Point, radius: number, feet: number) {
  const near = nearbyOf(floor, point.x, point.z)
  if (!near) return
  for (const prop of near.props) if (!isClimbable(prop) || topOf(prop) > feet) pushFromRect(point, prop.collider!, radius)
  for (const wall of near.walls) pushFromSegment(point, wall, radius + WALL_THICKNESS / 2)
}

export function canStand({ floor, x, z }: Body) {
  const point = { x, z }
  pushFromFixed(floor, point, LENIENT_RADIUS, -Infinity)
  return distance(point, { x, z }) < SLACK
}

function stopAtLedge(floor: Floor, point: Point, from: Point, limit: number) {
  const ground = groundAt(floor, from.x, from.z)
  const isTooHigh = (x: number, z: number) => groundAt(floor, x, z) - ground > limit
  if (!isTooHigh(point.x, point.z)) return
  if (isTooHigh(point.x, from.z)) point.x = from.x
  else point.z = from.z
  if (isTooHigh(point.x, point.z)) point.z = from.z
}

export class World {
  readonly doorOpen: boolean[] = passages.map(() => false)
  readonly doorLocked: boolean[] = passages.map(() => false)
  shutters: readonly Shutter[] = []

  sync({ doors: open, locked, shutters }: { doors: readonly boolean[]; locked: readonly boolean[]; shutters: readonly Shutter[] }) {
    for (let i = 0; i < passages.length; i++) {
      this.doorOpen[i] = open[i]
      this.doorLocked[i] = locked[i]
    }
    this.shutters = shutters
  }

  barred(a: Body, b: Body) {
    if (a.floor !== b.floor) return false
    return (
      this.shutters.some((shutter) => shutter.floor === a.floor && crosses(a, b, shutter)) ||
      doorSegments.some((segment, i) => this.doorLocked[i] && passages[i].floor === a.floor && crosses(a, b, segment))
    )
  }

  private resolve(floor: Floor, point: Point, radius: number, feet: number) {
    pushFromFixed(floor, point, radius, feet)
    for (const i of passagesOn.get(floor) ?? []) {
      if (this.doorOpen[i]) continue
      if (Math.abs(passages[i].x - point.x) < 3 && Math.abs(passages[i].z - point.z) < 3) pushFromSegment(point, doorSegments[i], radius + 0.04)
    }
    for (const shutter of this.shutters) if (shutter.floor === floor) pushFromSegment(point, shutter, radius + 0.04)
  }

  move(body: Body, dx: number, dz: number, radius: number, lift?: number): Body {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12))
    const point = { x: body.x, z: body.z }
    const limit = lift === undefined ? Infinity : Math.max(LEDGE, lift + TOE)
    let floor = body.floor
    for (let step = 0; step < steps; step++) {
      const { x, z } = point
      const feet = groundAt(floor, x, z) + (lift ? lift + TOE : 0)
      point.x += dx / steps
      point.z += dz / steps
      if (isInSpace({ floor })) keepInSpace(point, radius)
      else for (let pass = 0; pass < 3; pass++) this.resolve(floor, point, radius, feet)
      stopAtLedge(floor, point, { x, z }, limit)
      floor = floorAt(floor, point.x, point.z)
    }
    return { floor, x: point.x, z: point.z }
  }

  clear(floor: Floor, a: Point, b: Point, eyeHeight: number): boolean {
    const sight = areaOf({ x1: a.x, z1: a.z, x2: b.x, z2: b.z })
    return !(
      opaqueWalls.some(({ wall, area }) => wall.floor === floor && touches(area, sight) && crosses(a, b, wall)) ||
      doorSegments.some((segment, i) => passages[i].floor === floor && !this.doorOpen[i] && !isGlazed[i] && crosses(a, b, segment)) ||
      this.shutters.some((shutter) => shutter.floor === floor && crosses(a, b, shutter)) ||
      obstacles.some(({ prop, area }) => prop.floor === floor && prop.height >= eyeHeight && touches(area, sight) && crossesRect(a, b, area))
    )
  }

  canTouch(a: Body, b: Body): boolean {
    if (a.floor !== b.floor) return false
    return !(
      highWalls.some((wall) => wall.floor === a.floor && crosses(a, b, wall)) ||
      doorSegments.some((segment, i) => passages[i].floor === a.floor && !this.doorOpen[i] && crosses(a, b, segment)) ||
      this.shutters.some((shutter) => shutter.floor === a.floor && crosses(a, b, shutter))
    )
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

const rideable = new Set(rooms.filter((entry) => ['corridor', 'canteen', 'library', 'lounge', 'dining', 'wardrobe', 'void'].includes(entry.kind)).map((entry) => `${entry.floor}${entry.id}`))
export const canRide = (body: Body) => rideable.has(`${body.floor}${roomAt(body.floor, body.x, body.z)?.id}`)

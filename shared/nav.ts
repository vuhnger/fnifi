import { type Floor, type Rect, type Stair, START, bounds, doors, floorAt, floors, isSolid, roomAt, rooms, spiralPoint, stairAt, stairMouth, stairs, walls, WALL_THICKNESS } from './building.ts'
import { props } from './furniture.ts'
import { memoize } from './math.ts'
import type { Body, Shutter } from './world.ts'

const SIZE = 0.4
const GREED = 1.15
const CLEARANCE = 0.32
const STAIR_COST = 14
const width = Math.ceil((bounds.x1 - bounds.x0) / SIZE)
const height = Math.ceil((bounds.z1 - bounds.z0) / SIZE)
const layer = width * height
const cells = layer * floors.length

const walkable = new Uint8Array(cells)
const extraCost = new Float32Array(cells)
const doorOfCell = new Int16Array(cells).fill(-1)
const links = new Map<number, { to: number; cost: number }[]>()

const cellX = (index: number) => bounds.x0 + ((index % width) + 0.5) * SIZE
const cellZ = (index: number) => bounds.z0 + (Math.floor((index % layer) / width) + 0.5) * SIZE
const cellFloor = (index: number): Floor => floors[0] + Math.floor(index / layer)

export const cellCenter = (index: number): Body => ({ floor: cellFloor(index), x: cellX(index), z: cellZ(index) })

function cellAt(floor: Floor, x: number, z: number) {
  const i = Math.min(width - 1, Math.max(0, Math.floor((x - bounds.x0) / SIZE)))
  const j = Math.min(height - 1, Math.max(0, Math.floor((z - bounds.z0) / SIZE)))
  return (floor - floors[0]) * layer + j * width + i
}

function segmentDistance(x: number, z: number, x1: number, z1: number, x2: number, z2: number) {
  const dx = x2 - x1
  const dz = z2 - z1
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - x1 - dx * t, z - z1 - dz * t)
}

function connect(from: number, to: number) {
  walkable[from] = 1
  links.set(from, [...(links.get(from) ?? []), { to, cost: STAIR_COST }])
}

function linkOf(stair: Stair, floor: Floor) {
  const { x, z } = stair.isSpiral ? spiralPoint(stair, floor === stair.floor ? 0.41 : 0.59, 0.95) : stairMouth(stair, floor)
  return cellAt(floor, x, z)
}

const isTread = (floor: Floor, x: number, z: number) => stairAt(floor, x, z)?.isSpiral === true && floorAt(floor, x, z) === floor

function build() {
  for (let index = 0; index < cells; index++) {
    const { floor, x, z } = cellCenter(index)
    const room = roomAt(floor, x, z)
    walkable[index] = room && (!isSolid(room) || isTread(floor, x, z)) ? 1 : 0
  }
  const stamp = (floor: Floor, x0: number, z0: number, x1: number, z1: number, distance: (x: number, z: number) => number) => {
    const reach = 0.9
    for (let z = z0 - reach; z <= z1 + reach; z += SIZE / 2) {
      for (let x = x0 - reach; x <= x1 + reach; x += SIZE / 2) {
        const index = cellAt(floor, x, z)
        const gap = distance(cellX(index), cellZ(index))
        if (gap < CLEARANCE) walkable[index] = 0
        else extraCost[index] = Math.max(extraCost[index], Math.max(0, 0.9 - gap))
      }
    }
  }
  for (const wall of walls) {
    stamp(wall.floor, Math.min(wall.x1, wall.x2), Math.min(wall.z1, wall.z2), Math.max(wall.x1, wall.x2), Math.max(wall.z1, wall.z2), (x, z) => segmentDistance(x, z, wall.x1, wall.z1, wall.x2, wall.z2) - WALL_THICKNESS / 2)
  }
  for (const { collider: area, floor } of props) {
    if (!area) continue
    stamp(floor, area.x0, area.z0, area.x1, area.z1, (x, z) => Math.hypot(Math.max(area.x0 - x, 0, x - area.x1), Math.max(area.z0 - z, 0, z - area.z1)))
  }
  for (const door of doors) {
    for (let across = -0.5; across <= 0.5; across += SIZE / 2) {
      const index = cellAt(door.floor, door.x + (door.alongX ? 0 : across), door.z + (door.alongX ? across : 0))
      walkable[index] = 1
      extraCost[index] = 0
    }
    for (let along = -door.width / 2; along <= door.width / 2; along += SIZE / 4) {
      for (const across of [-SIZE / 2, 0, SIZE / 2]) {
        doorOfCell[cellAt(door.floor, door.x + (door.alongX ? along : across), door.z + (door.alongX ? across : along))] = door.id
      }
    }
  }
  for (const stair of stairs) {
    const [low, high] = [stair.floor, stair.floor + 1].map((floor) => linkOf(stair, floor))
    connect(low, high)
    connect(high, low)
  }
}

function dropIslands() {
  const reached = new Uint8Array(cells)
  const queue = [cellAt(START.floor, START.x, START.z)]
  reached[queue[0]] = 1
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head]
    for (const next of [index + 1, index - 1, index + width, index - width, ...(links.get(index) ?? []).map(({ to }) => to)]) {
      if (next < 0 || !walkable[next] || reached[next]) continue
      reached[next] = 1
      queue.push(next)
    }
  }
  walkable.set(reached)
}

build()
dropIslands()

export function nearestCell(floor: Floor, x: number, z: number): number {
  const start = cellAt(floor, x, z)
  if (walkable[start]) return start
  let best = -1
  let bestDistance = Infinity
  for (let radius = 1; radius < 8 && best < 0; radius++) {
    for (let j = -radius; j <= radius; j++) {
      for (let i = -radius; i <= radius; i++) {
        const index = cellAt(floor, x + i * SIZE, z + j * SIZE)
        const distance = Math.hypot(cellX(index) - x, cellZ(index) - z)
        if (walkable[index] && distance < bestDistance) {
          best = index
          bestDistance = distance
        }
      }
    }
  }
  return best
}

const cost = new Float32Array(cells)
const parent = new Int32Array(cells)
const visited = new Uint32Array(cells)
const closed = new Uint32Array(cells)
let stamp = 0

class Heap {
  private readonly items: number[] = []
  private readonly keys: number[] = []

  get size() {
    return this.items.length
  }

  push(item: number, key: number) {
    let index = this.items.length
    this.items.push(item)
    this.keys.push(key)
    while (index > 0) {
      const up = (index - 1) >> 1
      if (this.keys[up] <= key) break
      this.items[index] = this.items[up]
      this.keys[index] = this.keys[up]
      index = up
    }
    this.items[index] = item
    this.keys[index] = key
  }

  pop() {
    const top = this.items[0]
    const item = this.items.pop()!
    const key = this.keys.pop()!
    const size = this.items.length
    if (size > 0) {
      let index = 0
      for (;;) {
        let child = index * 2 + 1
        if (child >= size) break
        if (child + 1 < size && this.keys[child + 1] < this.keys[child]) child++
        if (this.keys[child] >= key) break
        this.items[index] = this.items[child]
        this.keys[index] = this.keys[child]
        index = child
      }
      this.items[index] = item
      this.keys[index] = key
    }
    return top
  }
}

const NEIGHBOURS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const

export type PathCost = { doorPenalty?: (door: number) => number; shutters?: readonly Shutter[]; stairs?: boolean }

export const gridLine = (x: number) => bounds.x0 + Math.round((x - bounds.x0) / SIZE) * SIZE

function severed(shutters: readonly Shutter[], index: number, next: number) {
  const floor = cellFloor(index)
  return shutters.some((shutter) => shutter.floor === floor && cellX(index) < shutter.x1 !== cellX(next) < shutter.x1 && cellZ(index) > Math.min(shutter.z1, shutter.z2) && cellZ(index) < Math.max(shutter.z1, shutter.z2))
}

const OFFSETS = NEIGHBOURS.map(([di, dj]) => di + dj * width)
const steps = new Float32Array(walkable.length * NEIGHBOURS.length)

function measureSteps() {
  for (let index = 0; index < walkable.length; index++) {
    if (!walkable[index]) continue
    const column = index % width
    const row = Math.floor((index % layer) / width)
    NEIGHBOURS.forEach(([di, dj, length], direction) => {
      if (column + di < 0 || column + di >= width || row + dj < 0 || row + dj >= height) return
      const next = index + OFFSETS[direction]
      if (!walkable[next] || !walkable[index + di] || !walkable[index + dj * width]) return
      steps[index * NEIGHBOURS.length + direction] = length * (1 + extraCost[next] * 1.4)
    })
  }
}

measureSteps()

function eachStep(index: number, { doorPenalty, shutters = [], stairs: climbs = true }: PathCost, visit: (next: number, step: number) => void) {
  for (let direction = 0; direction < OFFSETS.length; direction++) {
    const step = steps[index * OFFSETS.length + direction]
    if (step === 0) continue
    const next = index + OFFSETS[direction]
    if (shutters.length > 0 && severed(shutters, index, next)) continue
    const door = doorOfCell[next]
    const penalty = door < 0 || !doorPenalty ? 0 : doorPenalty(door)
    if (penalty !== Infinity) visit(next, step + penalty)
  }
  if (climbs) for (const { to, cost } of links.get(index) ?? []) visit(to, cost)
}

export function findPath(from: Body, to: Body, options: PathCost = {}): Body[] | null {
  const start = nearestCell(from.floor, from.x, from.z)
  const goal = nearestCell(to.floor, to.x, to.z)
  if (start < 0 || goal < 0) return null
  stamp++
  const goalX = cellX(goal)
  const goalZ = cellZ(goal)
  const goalFloor = cellFloor(goal)
  const estimate = (index: number) => Math.hypot(cellX(index) - goalX, cellZ(index) - goalZ) / SIZE + Math.abs(cellFloor(index) - goalFloor) * STAIR_COST
  const heap = new Heap()
  cost[start] = 0
  parent[start] = -1
  visited[start] = stamp
  heap.push(start, estimate(start))
  while (heap.size > 0) {
    const index = heap.pop()
    if (closed[index] === stamp) continue
    closed[index] = stamp
    if (index === goal) return trace(goal)
    eachStep(index, options, (next, step) => {
      if (closed[next] === stamp) return
      const total = cost[index] + step
      if (visited[next] === stamp && total >= cost[next]) return
      visited[next] = stamp
      cost[next] = total
      parent[next] = index
      heap.push(next, total + estimate(next) * GREED)
    })
  }
  return null
}

export function distancesFrom(from: Body, options: PathCost = {}): (to: Body) => number {
  const start = nearestCell(from.floor, from.x, from.z)
  const lengths = new Float32Array(cells).fill(Infinity)
  const settled = new Uint8Array(cells)
  const heap = new Heap()
  if (start >= 0) {
    lengths[start] = 0
    heap.push(start, 0)
  }
  while (heap.size > 0) {
    const index = heap.pop()
    if (settled[index]) continue
    settled[index] = 1
    eachStep(index, options, (next, step) => {
      if (lengths[index] + step >= lengths[next]) return
      lengths[next] = lengths[index] + step
      heap.push(next, lengths[next])
    })
  }
  return (to) => {
    const index = nearestCell(to.floor, to.x, to.z)
    return index < 0 ? Infinity : lengths[index] * SIZE
  }
}

export function regionFrom(from: Body, options: PathCost = {}): (body: Body) => boolean {
  const start = nearestCell(from.floor, from.x, from.z)
  const reached = new Uint8Array(cells)
  const queue = start < 0 ? [] : [start]
  if (start >= 0) reached[start] = 1
  for (let head = 0; head < queue.length; head++) {
    eachStep(queue[head], options, (next) => {
      if (reached[next]) return
      reached[next] = 1
      queue.push(next)
    })
  }
  return (body) => {
    const index = nearestCell(body.floor, body.x, body.z)
    return index >= 0 && reached[index] === 1
  }
}

const lockedOn = (night: number) => (door: number) => (doors[door].opensNight > night ? Infinity : 0)

const openRoomsOn = memoize((night: number) => {
  const isReached = regionFrom(START, { doorPenalty: lockedOn(night) })
  const isOpen = (floor: Floor, area: Rect) => {
    for (let x = area.x0 + SIZE; x < area.x1; x += SIZE) {
      for (let z = area.z0 + SIZE; z < area.z1; z += SIZE) if (isWalkable({ floor, x, z }) && isReached({ floor, x, z })) return true
    }
    return false
  }
  return new Set(rooms.filter(({ floor, rects }) => rects.some((area) => isOpen(floor, area))))
})

export function isOpenOn(night: number, { floor, x, z }: Body) {
  const room = roomAt(floor, x, z)
  return room !== null && openRoomsOn(night).has(room)
}

export const doorAt = (body: Body) => doorOfCell[cellAt(body.floor, body.x, body.z)]

function trace(goal: number) {
  const path: Body[] = []
  for (let index = goal; index >= 0; index = parent[index]) path.push(cellCenter(index))
  return path.reverse()
}

export function walkableLine(floor: Floor, a: { x: number; z: number }, b: { x: number; z: number }) {
  const distance = Math.hypot(b.x - a.x, b.z - a.z)
  const steps = Math.ceil(distance / 0.2)
  for (let step = 1; step <= steps; step++) {
    const t = step / steps
    const index = cellAt(floor, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)
    if (!walkable[index] || doorOfCell[index] >= 0) return false
  }
  return true
}

export const isWalkable = (body: Body) => walkable[cellAt(body.floor, body.x, body.z)] === 1

export function distanceToWalkable(body: Body) {
  const index = nearestCell(body.floor, body.x, body.z)
  return index < 0 ? Infinity : Math.hypot(cellX(index) - body.x, cellZ(index) - body.z)
}

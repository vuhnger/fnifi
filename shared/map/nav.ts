import { type Floor, type Opening, type Rect, type Room, type Stair, CARD_DOOR, START, bounds, descents, doors, floorAt, floors, isSolid, outlineOf, passages, roomAt, rooms, spiralPoint, stairAt, stairMouth, stairs, walls, WALL_THICKNESS } from './building.ts'
import { props } from './furniture/furniture.ts'
import { LIFT, liftFloors } from '../objects/lift.ts'
import { type Point, clamp, distance, memoize } from '../common/math.ts'
import type { Body, Shutter } from './world.ts'

const SIZE = 0.4
const GREED = 1.15
const CLEARANCE = 0.32
const ELSEWHERE = 100
const SEARCH_CELLS = 12
const STAIR_COST = 14
const LIFT_COST = 14
const LIFT_FLOOR_COST = 7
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

const columnOf = (x: number) => Math.floor((x - bounds.x0) / SIZE)
const rowOf = (z: number) => Math.floor((z - bounds.z0) / SIZE)

let cells = 0
const grids = floors.map((floor) => {
  const { x0, z0, x1, z1 } = outlineOf(rooms.filter((entry) => entry.floor === floor))
  const [left, top] = [columnOf(x0), rowOf(z0)]
  const width = columnOf(x1) - left + 1
  const height = rowOf(z1) - top + 1
  const first = cells
  cells += width * height
  return { floor, left, top, width, height, first, offsets: NEIGHBOURS.map(([di, dj]) => di + dj * width) }
})

const xs = new Float64Array(cells)
const zs = new Float64Array(cells)
const gridOf = new Uint8Array(cells)
grids.forEach(({ left, top, width, height, first }, grid) => {
  for (let index = 0; index < width * height; index++) {
    xs[first + index] = bounds.x0 + (left + (index % width) + 0.5) * SIZE
    zs[first + index] = bounds.z0 + (top + Math.floor(index / width) + 0.5) * SIZE
    gridOf[first + index] = grid
  }
})

const walkable = new Uint8Array(cells)
const extraCost = new Float32Array(cells)
const doorOfCell = new Int16Array(cells).fill(-1)
const links = new Map<number, { to: number; cost: number }[]>()
const isLinked = new Uint8Array(cells)
const roomOfCell: (Room | null)[] = []

const cellFloor = (index: number): Floor => floors[gridOf[index]]

export const cellCenter = (index: number): Body => ({ floor: cellFloor(index), x: xs[index], z: zs[index] })

function cellAt(floor: Floor, x: number, z: number) {
  const { left, top, width, height, first } = grids[floor - floors[0]]
  const i = clamp(columnOf(x) - left, 0, width - 1)
  const j = clamp(rowOf(z) - top, 0, height - 1)
  return first + j * width + i
}

function segmentDistance(x: number, z: number, x1: number, z1: number, x2: number, z2: number) {
  const dx = x2 - x1
  const dz = z2 - z1
  const t = clamp(((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return Math.hypot(x - x1 - dx * t, z - z1 - dz * t)
}

function connect(from: number, to: number) {
  walkable[from] = 1
  isLinked[from] = 1
  links.set(from, [...(links.get(from) ?? []), { to, cost: STAIR_COST }])
}

function linkOf(stair: Stair, floor: Floor) {
  const { x, z } = stair.isSpiral ? spiralPoint(stair, floor === stair.floor ? 0.41 : 0.59, 0.95) : stairMouth(stair, floor)
  return cellAt(floor, x, z)
}

const isTread = (floor: Floor, x: number, z: number) => stairAt(floor, x, z)?.isSpiral === true && floorAt(floor, x, z) === floor

const cabs = new Map(liftFloors.map((floor) => [cellAt(floor, LIFT.x, LIFT.z), floor]))

function openDoorway(door: Opening & { id: number }) {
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

function build() {
  for (let index = 0; index < cells; index++) {
    const { floor, x, z } = cellCenter(index)
    const room = roomAt(floor, x, z)
    roomOfCell[index] = room
    walkable[index] = room && (!isSolid(room) || isTread(floor, x, z)) ? 1 : 0
  }
  const stamp = (floor: Floor, x0: number, z0: number, x1: number, z1: number, distance: (x: number, z: number) => number) => {
    const reach = 0.9
    for (let z = z0 - reach; z <= z1 + reach; z += SIZE / 2) {
      for (let x = x0 - reach; x <= x1 + reach; x += SIZE / 2) {
        const index = cellAt(floor, x, z)
        const gap = distance(xs[index], zs[index])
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
  passages.forEach(openDoorway)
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
    const sides = grids[gridOf[index]].offsets.slice(0, 4).map((offset) => index + offset)
    for (const next of [...sides, ...(links.get(index) ?? []).map(({ to }) => to)]) {
      if (!walkable[next] || reached[next]) continue
      reached[next] = 1
      queue.push(next)
    }
  }
  walkable.set(reached)
}

build()
dropIslands()

function walkableAround(floor: Floor, x: number, z: number, radius: number) {
  const found: number[] = []
  for (let j = -radius; j <= radius; j++) {
    for (let i = -radius; i <= radius; i++) {
      const index = cellAt(floor, x + i * SIZE, z + j * SIZE)
      if (walkable[index]) found.push(index)
    }
  }
  return found
}

export function nearestCell(floor: Floor, x: number, z: number): number {
  const start = cellAt(floor, x, z)
  if (walkable[start]) return start
  const room = roomAt(floor, x, z)
  let best = -1
  let bestDistance = Infinity
  for (let radius = 1; radius < SEARCH_CELLS && bestDistance >= ELSEWHERE; radius++) {
    for (const index of walkableAround(floor, x, z, radius)) {
      const distance = Math.hypot(xs[index] - x, zs[index] - z) + (roomOfCell[index] === room ? 0 : ELSEWHERE)
      if (distance >= bestDistance) continue
      best = index
      bestDistance = distance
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

export type PathCost = { doorPenalty?: (door: number) => number; shutters?: readonly Shutter[]; stairs?: boolean; lift?: Floor }

export const gridLine = (x: number) => bounds.x0 + Math.round((x - bounds.x0) / SIZE) * SIZE

function severed(shutters: readonly Shutter[], index: number, next: number) {
  const floor = cellFloor(index)
  return shutters.some((shutter) => shutter.floor === floor && xs[index] < shutter.x1 !== xs[next] < shutter.x1 && zs[index] > Math.min(shutter.z1, shutter.z2) && zs[index] < Math.max(shutter.z1, shutter.z2))
}

const steps = new Float32Array(cells * NEIGHBOURS.length)

function measureSteps() {
  for (let index = 0; index < cells; index++) {
    if (!walkable[index]) continue
    const { width, height, first, offsets } = grids[gridOf[index]]
    const column = (index - first) % width
    const row = Math.floor((index - first) / width)
    NEIGHBOURS.forEach(([di, dj, length], direction) => {
      if (column + di < 0 || column + di >= width || row + dj < 0 || row + dj >= height) return
      const next = index + offsets[direction]
      if (!walkable[next] || !walkable[index + di] || !walkable[index + dj * width]) return
      steps[index * NEIGHBOURS.length + direction] = length * (1 + extraCost[next] * 1.4)
    })
  }
}

measureSteps()

function eachRide(index: number, lift: Floor, visit: (next: number, step: number) => void) {
  const from = cabs.get(index)
  if (from === undefined) return
  for (const [cab, to] of cabs) if (to !== from) visit(cab, LIFT_COST + LIFT_FLOOR_COST * (Math.abs(lift - from) + Math.abs(to - from)))
}

export const closedWays = (door: number) => (door < doors.length && !descents.includes(door) ? 0 : Infinity)

function eachStep(index: number, { doorPenalty = closedWays, shutters = [], stairs: climbs = true, lift }: PathCost, visit: (next: number, step: number) => void) {
  const { offsets } = grids[gridOf[index]]
  for (let direction = 0; direction < offsets.length; direction++) {
    const step = steps[index * offsets.length + direction]
    if (step === 0) continue
    const next = index + offsets[direction]
    if (shutters.length > 0 && severed(shutters, index, next)) continue
    const door = doorOfCell[next]
    const penalty = door < 0 ? 0 : doorPenalty(door)
    if (penalty !== Infinity) visit(next, step + penalty)
  }
  if (climbs && isLinked[index]) for (const { to, cost } of links.get(index)!) visit(to, cost)
  if (lift !== undefined) eachRide(index, lift, visit)
}

const flightAt = ({ floor, x, z }: Body) => {
  const stair = stairAt(floor, x, z)
  return stair && !stair.isSpiral ? stair : null
}

export function mouthsAround(body: Body): Body[] {
  const stair = flightAt(body)
  return stair ? [stair.floor, stair.floor + 1].map((floor) => cellCenter(linkOf(stair, floor))) : []
}

export function entryTo(from: Body): Body {
  const stair = flightAt(from)
  return stair ? { floor: from.floor, ...stairMouth(stair, from.floor) } : from
}

function cellOf(body: Body) {
  const { floor, x, z } = entryTo(body)
  return nearestCell(floor, x, z)
}

export function findPath(from: Body, to: Body, options: PathCost = {}): Body[] | null {
  const flight = flightAt(from)
  if (flight && flight === flightAt(to)) return [{ floor: to.floor, x: to.x, z: to.z }]
  const start = cellOf(from)
  const goal = cellOf(to)
  if (start < 0 || goal < 0) return null
  stamp++
  const goalX = xs[goal]
  const goalZ = zs[goal]
  const goalFloor = cellFloor(goal)
  const climb = (stories: number) => (options.lift === undefined ? stories * STAIR_COST : Math.min(stories * STAIR_COST, LIFT_COST + stories * LIFT_FLOOR_COST))
  const estimate = (index: number) => Math.hypot(xs[index] - goalX, zs[index] - goalZ) / SIZE + climb(Math.abs(cellFloor(index) - goalFloor))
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

type Distances = { to: (body: Body) => number; settle: (count: number) => boolean }

export function distancesFrom(from: Body, options: PathCost = {}): Distances {
  const start = cellOf(from)
  const lengths = new Float32Array(cells).fill(Infinity)
  const settled = new Uint8Array(cells)
  const heap = new Heap()
  if (start >= 0) {
    lengths[start] = 0
    heap.push(start, 0)
  }
  const settleNext = () => {
    const index = heap.pop()
    if (settled[index]) return
    settled[index] = 1
    eachStep(index, options, (next, step) => {
      if (lengths[index] + step >= lengths[next]) return
      lengths[next] = lengths[index] + step
      heap.push(next, lengths[next])
    })
  }
  return {
    to: (body) => {
      const index = cellOf(body)
      if (index < 0) return Infinity
      while (!settled[index] && heap.size > 0) settleNext()
      return lengths[index] * SIZE
    },
    settle: (count) => {
      for (let left = count; left > 0 && heap.size > 0; left--) settleNext()
      return heap.size === 0
    },
  }
}

export function regionFrom(from: Body, options: PathCost = {}): (body: Body) => boolean {
  const start = cellOf(from)
  const reached = new Uint8Array(cells)
  const queue = new Int32Array(cells)
  let found = 0
  const reach = (index: number) => {
    if (reached[index]) return
    reached[index] = 1
    queue[found++] = index
  }
  if (start >= 0) reach(start)
  for (let head = 0; head < found; head++) eachStep(queue[head], options, reach)
  return (body) => {
    const index = cellOf(body)
    return index >= 0 && reached[index] === 1
  }
}

const lockedOn = (night: number) => (door: number) => (passages[door].opensNight > night || door === CARD_DOOR.id ? Infinity : 0)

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

export const lengthOf = (path: readonly Body[]) => path.reduce((length, spot, index) => length + (index > 0 ? distance(spot, path[index - 1]) : 0), 0)

export function walkableLine(floor: Floor, a: Point, b: Point, throughDoors = false) {
  const steps = Math.ceil(distance(a, b) / 0.2)
  for (let step = 1; step <= steps; step++) {
    const t = step / steps
    const index = cellAt(floor, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)
    if (!walkable[index] || doorOfCell[index] >= (throughDoors ? doors.length : 0)) return false
  }
  return true
}

export const isWalkable = (body: Body) => walkable[cellAt(body.floor, body.x, body.z)] === 1

export function distanceToWalkable(body: Body) {
  const index = nearestCell(body.floor, body.x, body.z)
  return index < 0 ? Infinity : Math.hypot(xs[index] - body.x, zs[index] - body.z)
}

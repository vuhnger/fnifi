import { type Floor, type Opening, type Room, type Stair, START, bounds, descents, doors, floorAt, floors, isSolid, getOutline, passages, roomAt, rooms, spiralPoint, stairAt, stairMouth, stairs, walls, WALL_THICKNESS } from './building.ts'
import { props } from './furniture/furniture.ts'
import { LIFT, liftFloors } from '../objects/lift.ts'
import { type Point, clamp, distance, segmentGap } from '../common/math.ts'
import type { Body, Shutter } from './world.ts'

export const SIZE = 0.4
const CLEARANCE = 0.32
const ELSEWHERE = 100
const SEARCH_CELLS = 12
export const STAIR_COST = 14
const LEDGE_CELLS = 3
export const LIFT_COST = 14
export const LIFT_FLOOR_COST = 7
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

const getColumn = (x: number) => Math.floor((x - bounds.x0) / SIZE)
const getRow = (z: number) => Math.floor((z - bounds.z0) / SIZE)

let cells = 0
const grids = floors.map((floor) => {
  const { x0, z0, x1, z1 } = getOutline(rooms.filter((entry) => entry.floor === floor))
  const [left, top] = [getColumn(x0), getRow(z0)]
  const width = getColumn(x1) - left + 1
  const height = getRow(z1) - top + 1
  const first = cells
  cells += width * height
  return { floor, left, top, width, height, first, offsets: NEIGHBOURS.map(([di, dj]) => di + dj * width) }
})

export const xs = new Float64Array(cells)
export const zs = new Float64Array(cells)
const gridOf = new Uint8Array(cells)
grids.forEach(({ left, top, width, height, first }, grid) => {
  for (let index = 0; index < width * height; index++) {
    xs[first + index] = bounds.x0 + (left + (index % width) + 0.5) * SIZE
    zs[first + index] = bounds.z0 + (top + Math.floor(index / width) + 0.5) * SIZE
    gridOf[first + index] = grid
  }
})

export const cellCount = cells
export const walkable = new Uint8Array(cells)
const extraCost = new Float32Array(cells)
export const doorOfCell = new Int16Array(cells).fill(-1)
const links = new Map<number, { to: number; cost: number }[]>()
const isLinked = new Uint8Array(cells)
const roomOfCell: (Room | null)[] = []

export const cellFloor = (index: number): Floor => floors[gridOf[index]]

export const rowLength = (index: number) => grids[gridOf[index]].width

export const cellCenter = (index: number): Body => ({ floor: cellFloor(index), x: xs[index], z: zs[index] })

export function cellAt(floor: Floor, x: number, z: number) {
  const { left, top, width, height, first } = grids[floor - floors[0]]
  const i = clamp(getColumn(x) - left, 0, width - 1)
  const j = clamp(getRow(z) - top, 0, height - 1)
  return first + j * width + i
}

export function cellBeyond(index: number, stories: number) {
  const floor = cellFloor(index) + stories
  if (!floors.includes(floor)) return -1
  const beyond = cellAt(floor, xs[index], zs[index])
  return Math.abs(xs[beyond] - xs[index]) + Math.abs(zs[beyond] - zs[index]) < SIZE / 2 ? beyond : -1
}

function connect(from: number, to: number) {
  walkable[from] = 1
  isLinked[from] = 1
  links.set(from, [...(links.get(from) ?? []), { to, cost: STAIR_COST }])
}

export function getStairCell(stair: Stair, floor: Floor) {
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
    stamp(wall.floor, Math.min(wall.x1, wall.x2), Math.min(wall.z1, wall.z2), Math.max(wall.x1, wall.x2), Math.max(wall.z1, wall.z2), (x, z) => segmentGap({ x, z }, wall) - WALL_THICKNESS / 2)
  }
  for (const { collider: area, floor } of props) {
    if (!area) continue
    stamp(floor, area.x0, area.z0, area.x1, area.z1, (x, z) => Math.hypot(Math.max(area.x0 - x, 0, x - area.x1), Math.max(area.z0 - z, 0, z - area.z1)))
  }
  passages.forEach(openDoorway)
  for (const stair of stairs) {
    const [low, high] = [stair.floor, stair.floor + 1].map((floor) => getStairCell(stair, floor))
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

export const rankOf = new Int32Array(cells)
export const walkableCount = walkable.reduce((count, isOpen, index) => {
  rankOf[index] = count
  return count + isOpen
}, 0)

const ledges = new Map<number, number[]>()

function linkLedge(high: number) {
  const { offsets } = grids[gridOf[high]]
  const edge = offsets.slice(0, 4).map((offset) => high + offset * LEDGE_CELLS).find((index) => roomOfCell[index]?.kind === 'void')
  if (edge === undefined) return
  const low = cellAt(cellFloor(edge) - 1, xs[edge], zs[edge])
  if (!walkable[low]) return
  for (const [from, to] of [[low, high], [high, low]]) ledges.set(from, [...(ledges.get(from) ?? []), to])
}

walkable.forEach((isOpen, index) => isOpen && linkLedge(index))

function walkableAround({ floor, x, z }: Body, radius: number) {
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
  const middle = cellCenter(start)
  let best = -1
  let bestDistance = Infinity
  for (let radius = 1; radius < SEARCH_CELLS && bestDistance >= ELSEWHERE; radius++) {
    for (const index of walkableAround(middle, radius)) {
      const distance = Math.hypot(xs[index] - x, zs[index] - z) + (roomOfCell[index] === room ? 0 : ELSEWHERE)
      if (distance >= bestDistance) continue
      best = index
      bestDistance = distance
    }
  }
  return best
}

export type PathCost = { doorPenalty?: (door: number) => number; shutters?: readonly Shutter[]; stairs?: boolean; lift?: Floor; canScale?: boolean }

export const gridLine = (x: number) => bounds.x0 + Math.round((x - bounds.x0) / SIZE) * SIZE

function isCrossed(shutters: readonly Shutter[], floor: Floor, x: number, z: number, toX: number) {
  for (const shutter of shutters) {
    const { x1, z1, z2 } = shutter
    if (shutter.floor === floor && x < x1 !== toX < x1 && z > Math.min(z1, z2) && z < Math.max(z1, z2)) return true
  }
  return false
}

function isBesideShutter(shutters: readonly Shutter[], index: number) {
  for (const { floor, x1 } of shutters) if (floor === cellFloor(index) && Math.abs(xs[index] - x1) <= SIZE) return true
  return false
}

export const isSevered = (shutters: readonly Shutter[], a: Body, b: Body) => isCrossed(shutters, a.floor, a.x, a.z, b.x)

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

const MOST_STEPS = 64
export const stepTo = new Int32Array(MOST_STEPS)
export const stepCost = new Float64Array(MOST_STEPS)
let stepCount = 0

function addStep(to: number, cost: number) {
  stepTo[stepCount] = to
  stepCost[stepCount++] = cost
}

function addRides(index: number, lift: Floor) {
  const from = cabs.get(index)
  if (from === undefined) return
  for (const [cab, to] of cabs) if (to !== from) addStep(cab, LIFT_COST + LIFT_FLOOR_COST * (Math.abs(lift - from) + Math.abs(to - from)))
}

export const closedWays = (door: number) => (door < doors.length && !descents.includes(door) ? 0 : Infinity)

function addClimbs(index: number, { stairs: climbs = true, lift, canScale }: PathCost) {
  if (climbs && isLinked[index]) for (const { to, cost } of links.get(index)!) addStep(to, cost)
  if (canScale) for (const to of ledges.get(index) ?? []) addStep(to, STAIR_COST)
  if (lift !== undefined) addRides(index, lift)
}

export function findSteps(index: number, options: PathCost) {
  const { doorPenalty = closedWays, shutters } = options
  const { offsets } = grids[gridOf[index]]
  const first = index * offsets.length
  const isBeside = shutters !== undefined && isBesideShutter(shutters, index)
  stepCount = 0
  for (let direction = 0; direction < offsets.length; direction++) {
    const step = steps[first + direction]
    if (step === 0) continue
    const next = index + offsets[direction]
    if (isBeside && isCrossed(shutters, cellFloor(index), xs[index], zs[index], xs[next])) continue
    const door = doorOfCell[next]
    const penalty = door < 0 ? 0 : doorPenalty(door)
    if (penalty !== Infinity) addStep(next, step + penalty)
  }
  addClimbs(index, options)
  return stepCount
}

export const doorAt = (body: Body) => doorOfCell[cellAt(body.floor, body.x, body.z)]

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

export function nearestWalkable(body: Body): Body {
  const index = nearestCell(body.floor, body.x, body.z)
  return index < 0 || isWalkable(body) ? body : cellCenter(index)
}

export function distanceToWalkable(body: Body) {
  const index = nearestCell(body.floor, body.x, body.z)
  return index < 0 ? Infinity : Math.hypot(xs[index] - body.x, zs[index] - body.z)
}

import { type Floor, type Rect, CARD_DOOR, START, passages, roomAt, rooms, stairAt, stairMouth } from './building.ts'
import { type PathCost, SIZE, STAIR_COST, LIFT_COST, LIFT_FLOOR_COST, xs, zs, cellCount, cellFloor, cellCenter, getStairCell, rankOf, walkableCount, nearestCell, stepTo, stepCost, findSteps, isWalkable } from './grid.ts'
import { isBlocked, createZoneCheck } from './zones.ts'
import { distance, memoize } from '../common/math.ts'
import { Heap } from '../common/heap.ts'
import type { Body } from './world.ts'

const GREED = 1.15

const cost = new Float32Array(cellCount)
const parent = new Int32Array(cellCount)
const visited = new Uint32Array(cellCount)
const closed = new Uint32Array(cellCount)
let stamp = 0

const flightAt = ({ floor, x, z }: Body) => {
  const stair = stairAt(floor, x, z)
  return stair && !stair.isSpiral ? stair : null
}

export function mouthsAround(body: Body): Body[] {
  const stair = flightAt(body)
  return stair ? [stair.floor, stair.floor + 1].map((floor) => cellCenter(getStairCell(stair, floor))) : []
}

export function findEntry(from: Body): Body {
  const stair = flightAt(from)
  return stair ? { floor: from.floor, ...stairMouth(stair, from.floor) } : from
}

function findBodyCell(body: Body) {
  const { floor, x, z } = findEntry(body)
  return nearestCell(floor, x, z)
}

const isShorter = (index: number, length: number) => closed[index] !== stamp && (visited[index] !== stamp || length < cost[index])

function createEstimate(goal: number, { lift }: PathCost) {
  const goalX = xs[goal]
  const goalZ = zs[goal]
  const goalFloor = cellFloor(goal)
  const climb = (stories: number) => (lift === undefined ? stories * STAIR_COST : Math.min(stories * STAIR_COST, LIFT_COST + stories * LIFT_FLOOR_COST))
  return (index: number) => Math.hypot(xs[index] - goalX, zs[index] - goalZ) / SIZE + climb(Math.abs(cellFloor(index) - goalFloor))
}

export function findPath(from: Body, to: Body, options: PathCost = {}): Body[] | null {
  const flight = flightAt(from)
  if (flight && flight === flightAt(to)) return [{ floor: to.floor, x: to.x, z: to.z }]
  const start = findBodyCell(from)
  const goal = findBodyCell(to)
  if (start < 0 || goal < 0 || !createZoneCheck(start, options)(goal)) return null
  stamp++
  const estimate = createEstimate(goal, options)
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
    const count = findSteps(index, options)
    for (let i = 0; i < count; i++) {
      const next = stepTo[i]
      const total = cost[index] + stepCost[i]
      if (!isShorter(next, total)) continue
      visited[next] = stamp
      cost[next] = total
      parent[next] = index
      heap.push(next, total + estimate(next) * GREED)
    }
  }
  return null
}

type Distances = { to: (body: Body) => number; settle: (count: number) => boolean }

export function measureDistances(from: Body, options: PathCost = {}): Distances {
  const start = findBodyCell(from)
  const lengths = new Float32Array(walkableCount).fill(Infinity)
  const settled = new Uint8Array(walkableCount)
  const heap = new Heap()
  if (start >= 0) {
    lengths[rankOf[start]] = 0
    heap.push(start, 0)
  }
  const settleNext = () => {
    const index = heap.pop()
    const rank = rankOf[index]
    if (settled[rank]) return
    settled[rank] = 1
    const count = findSteps(index, options)
    for (let i = 0; i < count; i++) {
      const next = rankOf[stepTo[i]]
      if (lengths[rank] + stepCost[i] >= lengths[next]) continue
      lengths[next] = lengths[rank] + stepCost[i]
      heap.push(stepTo[i], lengths[next])
    }
  }
  return {
    to: (body) => {
      const index = findBodyCell(body)
      if (index < 0) return Infinity
      const rank = rankOf[index]
      while (!settled[rank] && heap.size > 0) settleNext()
      return lengths[rank] * SIZE
    },
    settle: (count) => {
      for (let left = count; left > 0 && heap.size > 0; left--) settleNext()
      return heap.size === 0
    },
  }
}

function floodCells(start: number, options: PathCost): (index: number) => boolean {
  const reached = new Uint8Array(cellCount)
  const queue = new Int32Array(cellCount)
  let found = 0
  const reach = (index: number) => {
    if (reached[index]) return
    reached[index] = 1
    queue[found++] = index
  }
  reach(start)
  for (let head = 0; head < found; head++) {
    const count = findSteps(queue[head], options)
    for (let i = 0; i < count; i++) reach(stepTo[i])
  }
  return (index) => reached[index] === 1
}

export function createRegion(from: Body, options: PathCost = {}): (body: Body) => boolean {
  const start = findBodyCell(from)
  if (start < 0) return () => false
  const isReached = options.shutters?.length || options.canScale || isBlocked(start, options) ? floodCells(start, options) : createZoneCheck(start, options)
  return (body) => {
    const index = findBodyCell(body)
    return index >= 0 && isReached(index)
  }
}

const lockedOn = (night: number) => (door: number) => (passages[door].opensNight > night || door === CARD_DOOR.id ? Infinity : 0)

export const LAST_OPENING = Math.max(...passages.map(({ opensNight }) => opensNight).filter(Number.isFinite))

const openRoomsOn = memoize((night: number) => {
  const isReached = createRegion(START, { doorPenalty: lockedOn(night) })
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
  return room !== null && openRoomsOn(Math.min(night, LAST_OPENING)).has(room)
}

function trace(goal: number) {
  const path: Body[] = []
  for (let index = goal; index >= 0; index = parent[index]) path.push(cellCenter(index))
  return path.reverse()
}

export const pathLength = (path: readonly Body[]) => path.reduce((length, spot, index) => length + (index > 0 ? distance(spot, path[index - 1]) : 0), 0)


import { FLOOR_HEIGHT, floorAt, floors, heightAt } from './building.ts'
import { type PathCost, cellAt, cellBeyond, cellCenter, cellCount, doorOfCell, isSevered, rowLength, walkable } from './grid.ts'
import { type Side, type Spot, type Matter, columnAt, facings, isBlocked, getMatter, sides, createTouch } from './surfaces.ts'
import type { Body } from './world.ts'
import { distance } from '../common/math.ts'
import { Heap } from '../common/heap.ts'
import { DOOR_HEIGHT } from './shapes.ts'

export type Perch = Spot & { side: Side; door: number }
export type Liking = Record<'up' | 'down' | 'wall', number>
type Stride = readonly [x: number, y: number, z: number]
type Tube = Float64Array

const LEVEL_HEIGHT = 0.4
const LEVELS = FLOOR_HEIGHT / LEVEL_HEIGHT
const REACH = LEVEL_HEIGHT / 2 + 1e-6
const HEADROOM = 2
const EAGERNESS = 1.15
const TUBE_CELLS = 9
const TUBE_STEP = 3
const MAX_CELLS = 40
const FLOOR_LEVELS = 4
const DOOR_LEVELS = DOOR_HEIGHT / LEVEL_HEIGHT
const TURN_COST = 1.5
const KNOWN = 1 << sides.length
const CORNERS = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]] as const
const matters: readonly Matter[] = ['air', 'solid', 'forbidden']
const strides = [-1, 0, 1]
  .flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z] as const)))
  .filter((stride) => [1, 2].includes(stride.filter(Boolean).length))
  .map((stride) => ({ stride, length: Math.hypot(...stride), corners: [0, 1, 2].filter((axis) => stride[axis] !== 0).map((axis) => [0, 1, 2].map((each) => (each === axis ? stride[each] : 0)) as unknown as Stride) }))

const holds = new Uint8Array(cellCount * LEVELS)
const filled = new Uint8Array(cellCount * LEVELS)
const travelled = new Float64Array(cellCount * LEVELS)
const parent = new Int32Array(cellCount * LEVELS)
const visited = new Uint32Array(cellCount * LEVELS)
const closed = new Uint32Array(cellCount * LEVELS)
let stamp = 0

function step(voxel: number, [x, y, z]: Stride) {
  const cell = Math.floor(voxel / LEVELS)
  const level = voxel - cell * LEVELS + y
  const across = z === 0 ? x : x + z * rowLength(cell)
  if (level >= 0 && level < LEVELS) return voxel + across * LEVELS + y
  const storey = cellBeyond(cell + across, level < 0 ? -1 : 1)
  return storey < 0 ? -1 : storey * LEVELS + ((level + LEVELS) % LEVELS)
}

const getVoxelCenter = (voxel: number): Spot => {
  const { floor, x, z } = cellCenter(Math.floor(voxel / LEVELS))
  return { x, y: floor * FLOOR_HEIGHT + ((voxel % LEVELS) + 0.5) * LEVEL_HEIGHT, z }
}

function voxelAt({ x, y, z }: Spot) {
  const level = Math.floor(y / LEVEL_HEIGHT + 1e-6)
  const floor = Math.floor(level / LEVELS)
  if (floor < floors[0] || floor > floors.at(-1)!) return -1
  const cell = cellAt(floor, x, z)
  const center = cellCenter(cell)
  return Math.max(Math.abs(center.x - x), Math.abs(center.z - z)) > LEVEL_HEIGHT * 0.6 ? -1 : cell * LEVELS + level - floor * LEVELS
}

const shifted = ({ x, y, z }: Spot, [dx, dy, dz]: Stride, steps: number): Spot => ({ x: x + dx * steps * LEVEL_HEIGHT, y: y + dy * steps * LEVEL_HEIGHT, z: z + dz * steps * LEVEL_HEIGHT })

function fillColumn(cell: number) {
  const { floor, ...spot } = cellCenter(cell)
  const column = columnAt(floor, spot, REACH)
  for (let level = 0; level < LEVELS; level++) filled[cell * LEVELS + level] = 1 + matters.indexOf(getMatter(column, (level + 0.5) * LEVEL_HEIGHT, floor * FLOOR_HEIGHT))
}

function getVoxelMatter(voxel: number): Matter {
  if (voxel < 0) return 'solid'
  if (filled[voxel] === 0) fillColumn(Math.floor(voxel / LEVELS))
  return matters[filled[voxel] - 1]
}

const inwards = sides.map((side) => facings[side].map((part) => 0 - part) as unknown as Stride)

function findHolds(voxel: number) {
  if (getVoxelMatter(voxel) !== 'air') return 0
  return sides.reduce((found, side, index) => {
    if (getVoxelMatter(step(voxel, inwards[index])) !== 'solid') return found
    let above = voxel
    for (let steps = 0; steps < HEADROOM; steps++) if (getVoxelMatter((above = step(above, facings[side]))) !== 'air') return found
    return found | (1 << index)
  }, 0)
}

function holdsAt(voxel: number) {
  if (voxel < 0) return 0
  if (holds[voxel] === 0) holds[voxel] = findHolds(voxel) | KNOWN
  return holds[voxel] & ~KNOWN
}

const CELLS_PER_STEP = 64

function* prepareHolds() {
  let count = 0
  for (let cell = 0; cell < cellCount; cell++) {
    if (!walkable[cell]) continue
    for (let level = 0; level < LEVELS; level++) holdsAt(cell * LEVELS + level)
    if (++count % CELLS_PER_STEP === 0) yield
  }
}

const preparation = prepareHolds()

export const prepareCrawlways = () => preparation.next().done === true

const isHeld = (voxel: number, side: Side) => (holdsAt(voxel) & (1 << sides.indexOf(side))) !== 0
const sidesAt = (voxel: number) => sides.filter((side) => isHeld(voxel, side))
const getSideLiking = (side: Side, liking: Liking) => (side === 'up' || side === 'down' ? liking[side] : liking.wall)

const bodyAt = (voxel: number): Body => cellCenter(Math.floor(voxel / LEVELS))
const findVoxelDoor = (voxel: number) => (voxel % LEVELS < DOOR_LEVELS ? doorOfCell[Math.floor(voxel / LEVELS)] : -1)

function floorVoxel(body: Body, side: 'up' | 'down') {
  const ground = heightAt(body.floor, body.x, body.z)
  const steps = side === 'up' ? FLOOR_LEVELS : LEVELS * 2
  for (let step = 0; step < steps; step++) {
    const voxel = voxelAt({ x: body.x, y: ground + (step + 0.5) * LEVEL_HEIGHT, z: body.z })
    if (isHeld(voxel, side)) return voxel
  }
  return -1
}

function nearestHold({ x, y, z, side }: Omit<Perch, 'door'>) {
  const out = facings[side]
  const near = [0.5, 1, 1.5].map((steps) => voxelAt(shifted({ x, y, z }, out, steps)))
  return near.find((voxel) => holdsAt(voxel) !== 0) ?? -1
}

function eachStride(voxel: number, tube: Tube, { doorPenalty, shutters = [] }: PathCost, visit: (next: number, length: number) => void) {
  for (const { stride, length, corners } of strides) {
    const next = step(voxel, stride)
    if (next < 0 || tube[Math.floor(next / LEVELS)] === Infinity || holdsAt(next) === 0) continue
    if (corners.length > 1 && corners.every((corner) => getVoxelMatter(step(voxel, corner)) !== 'air')) continue
    if (shutters.length > 0 && isSevered(shutters, bodyAt(voxel), bodyAt(next))) continue
    const door = findVoxelDoor(next)
    const penalty = door < 0 ? 0 : (doorPenalty?.(door) ?? 0)
    if (penalty !== Infinity) visit(next, length + penalty)
  }
}

const disc = Array.from({ length: (2 * TUBE_CELLS + 1) ** 2 }, (_, index) => [(index % (2 * TUBE_CELLS + 1)) - TUBE_CELLS, Math.floor(index / (2 * TUBE_CELLS + 1)) - TUBE_CELLS])
  .map(([x, z]) => ({ x: x * LEVEL_HEIGHT, z: z * LEVEL_HEIGHT, steps: Math.hypot(x, z) }))
  .filter(({ steps }) => steps <= TUBE_CELLS)

function tubeAround(path: readonly Body[]): Tube {
  const tube = new Float64Array(cellCount).fill(Infinity)
  const stories = [...new Set(path.map(({ floor }) => floor))]
  const widen = (x: number, z: number, left: number) => {
    for (const spot of disc) {
      for (const floor of stories) {
        const cell = cellAt(floor, x + spot.x, z + spot.z)
        tube[cell] = Math.min(tube[cell], left + spot.steps)
      }
    }
  }
  const end = path.at(-1)!
  widen(end.x, end.z, 0)
  let left = 0
  let next = end
  for (const body of path.toReversed()) {
    const steps = distance(body, next) / LEVEL_HEIGHT
    if (steps < TUBE_STEP && body !== path[0]) continue
    const parts = Math.ceil(steps / TUBE_STEP)
    for (let part = 1; part <= parts; part++) widen(next.x + ((body.x - next.x) * part) / parts, next.z + ((body.z - next.z) * part) / parts, left + (steps * part) / parts)
    left += steps
    next = body
  }
  return tube
}

function search(start: number, goal: number, tube: Tube, liking: Liking, options: PathCost): number[] | null {
  const least = Math.min(...Object.values(liking)) * EAGERNESS
  const costs = Array.from({ length: KNOWN }, (_, mask) => Math.max(...sides.map((side, index) => (mask & (1 << index) ? getSideLiking(side, liking) : 0))))
  stamp++
  travelled[start] = 0
  parent[start] = -1
  visited[start] = stamp
  const heap = new Heap()
  heap.push(start, 0)
  while (heap.size > 0) {
    const voxel = heap.pop()
    if (closed[voxel] === stamp) continue
    closed[voxel] = stamp
    if (voxel === goal) return trace(goal)
    eachStride(voxel, tube, options, (next, length) => {
      if (closed[next] === stamp) return
      const cost = travelled[voxel] + length * costs[holdsAt(next)]
      if (visited[next] === stamp && travelled[next] <= cost) return
      visited[next] = stamp
      travelled[next] = cost
      parent[next] = voxel
      heap.push(next, cost + tube[Math.floor(next / LEVELS)] * least)
    })
  }
  return null
}

function trace(goal: number) {
  const voxels: number[] = []
  for (let voxel = goal; voxel >= 0; voxel = parent[voxel]) voxels.push(voxel)
  return voxels.reverse()
}

function chooseSides(voxels: readonly number[], first: Side, liking: Liking) {
  type Choice = { cost: number; sides: Side[] }
  let choices = new Map<Side, Choice>([[first, { cost: 0, sides: [] }]])
  for (const voxel of voxels) {
    const next = new Map<Side, Choice>()
    for (const side of sidesAt(voxel)) {
      for (const [before, choice] of choices) {
        const cost = choice.cost + getSideLiking(side, liking) + (side === before ? 0 : TURN_COST)
        if (cost < (next.get(side)?.cost ?? Infinity)) next.set(side, { cost, sides: [...choice.sides, side] })
      }
    }
    choices = next
  }
  return [...choices.values()].reduce((best, choice) => (choice.cost < best.cost ? choice : best)).sides
}

function isStraight(from: number, to: number, side: Side) {
  const [a, b] = [getVoxelCenter(from), getVoxelCenter(to)]
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (LEVEL_HEIGHT / 2))
  return Array.from({ length: steps }, (_, step) => (step + 1) / steps).every((share) => {
    const voxel = voxelAt({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, z: a.z + (b.z - a.z) * share })
    return isHeld(voxel, side) && findVoxelDoor(voxel) < 0
  })
}

function straighten(voxels: readonly number[], chosen: readonly Side[]) {
  const kept: number[] = []
  for (let from = 0; from < voxels.length;) {
    kept.push(from)
    let next = from + 1
    while (next + 1 < voxels.length && chosen[next + 1] === chosen[from] && isStraight(voxels[from], voxels[next + 1], chosen[from])) next++
    from = next
  }
  return kept
}

function perchOn(voxel: number, side: Side): Perch {
  return { ...createTouch(getVoxelCenter(voxel), side, LEVEL_HEIGHT * 1.5), side, door: findVoxelDoor(voxel) }
}

function cornerBetween(from: Omit<Perch, 'door'>, to: Perch): Perch | null {
  const out = [0, 1, 2].map((axis) => Math.sign(facings[from.side][axis] + facings[to.side][axis])) as unknown as Stride
  if (!isBlocked(from, to, out)) return null
  const corners = CORNERS.map(([x, y, z]) => ({ ...to, x: x ? to.x : from.x, y: y ? to.y : from.y, z: z ? to.z : from.z, side: from.side }))
  return corners.find((corner) => !isBlocked(from, corner, out) && !isBlocked(corner, to, out)) ?? null
}

export const roundCorners = (from: Omit<Perch, 'door'>, perches: readonly Perch[]) =>
  perches.flatMap((perch, index) => [cornerBetween(perches[index - 1] ?? from, perch) ?? [], perch].flat())

export const standOn = (body: Body): Omit<Perch, 'door'> => ({ x: body.x, y: heightAt(body.floor, body.x, body.z), z: body.z, side: 'up' })
export const bodyOn = ({ x, y, z }: Spot): Body => {
  const floor = Math.floor(y / FLOOR_HEIGHT + 1e-2)
  return { floor: floorAt(floor, x, z), x, z }
}

export function perchAbove(body: Body): Perch | null {
  const voxel = floorVoxel(body, 'down')
  return voxel < 0 ? null : perchOn(voxel, 'down')
}

function crawlableStart(path: readonly Body[]) {
  const end = path.findIndex((body, index) => index >= MAX_CELLS || floorVoxel(body, 'up') < 0 || Math.abs(body.floor - path[Math.max(0, index - 1)].floor) > 1)
  return end < 0 ? path : path.slice(0, end)
}

export function findCrawlway(from: Omit<Perch, 'door'>, path: readonly Body[], liking: Liking, options: PathCost & { isHanging?: boolean } = {}): { perches: Perch[]; covered: number } | null {
  const stretch = crawlableStart(path)
  const start = from.side === 'up' ? floorVoxel(bodyOn(from), 'up') : nearestHold(from)
  if (start < 0 || stretch.length === 0) return null
  const end = stretch.at(-1)!
  const hanging = options.isHanging && stretch.length === path.length ? floorVoxel(end, 'down') : -1
  const voxels = search(start, hanging < 0 ? floorVoxel(end, 'up') : hanging, tubeAround(stretch), liking, options)
  if (!voxels) return null
  const chosen = chooseSides(voxels, from.side, liking)
  return { perches: straighten(voxels, chosen).map((index) => perchOn(voxels[index], chosen[index])), covered: stretch.length }
}

import { type PathCost, doorAt, isSevered, isWalkable } from './grid.ts'
import { findPath } from './nav.ts'
import { stairAt } from './building.ts'
import { distance } from '../common/math.ts'
import { type Body, canStand } from './world.ts'

const STEP = 0.1
const MOST_SPOTS = 1500
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

type Spot = { body: Body; i: number; j: number; from: Spot | null }

const isPassable = (body: Body) => doorAt(body) < 0 && canStand(body)

function hasTurned({ i, j, from }: Spot, next: Spot) {
  return !from || next.i - i !== i - from.i || next.j - j !== j - from.j
}

function traceCorners(last: Spot) {
  const corners: Body[] = []
  let next = last
  for (let spot = last.from; spot; spot = spot.from) {
    if (next === last || hasTurned(spot, next)) corners.unshift(spot.body)
    next = spot
  }
  return [...corners, last.body]
}

function wayOut(body: Body): Body[] {
  if (isWalkable(body) || stairAt(body.floor, body.x, body.z)) return [body]
  const spots: Spot[] = [{ body, i: 0, j: 0, from: null }]
  const seen = new Set(['0,0'])
  for (let head = 0; head < spots.length && head < MOST_SPOTS; head++) {
    const spot = spots[head]
    if (isWalkable(spot.body)) return traceCorners(spot)
    for (const [di, dj] of SIDES) {
      const [i, j] = [spot.i + di, spot.j + dj]
      const next = { floor: body.floor, x: body.x + i * STEP, z: body.z + j * STEP }
      if (seen.has(`${i},${j}`) || !isPassable(next)) continue
      seen.add(`${i},${j}`)
      spots.push({ body: next, i, j, from: spot })
    }
  }
  return [body]
}

function isStraightAisle(from: Body, to: Body, { shutters = [] }: PathCost) {
  if (from.floor !== to.floor || (isWalkable(from) && isWalkable(to)) || isSevered(shutters, from, to)) return false
  const steps = Math.ceil(distance(from, to) / STEP)
  return Array.from({ length: steps }, (_, step) => step / steps).every((t) => isPassable({ floor: from.floor, x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t }))
}

export function findWay(from: Body, to: Body, options: PathCost): Body[] | null {
  if (isStraightAisle(from, to, options)) return [to]
  const out = wayOut(from)
  const back = wayOut(to)
  const path = findPath(out.at(-1)!, back.at(-1)!, options)
  return path && [...out.slice(1, -1), ...path, ...back.slice(0, -1).reverse()]
}

import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import { type Point, EAST, NORTH, WEST } from '../common/math.ts'
import type { Rect } from './shapes.ts'

export type Dressing = 'desk' | 'chair' | 'cabinet' | 'shelf' | 'bench'
export type Furnishing = Point & { model: Dressing; yaw: number; area: Rect | null }
export type Corner = Point & { sideX: number; sideZ: number }

export const QUARTER = 1.05
const sizes: Record<Dressing, readonly [width: number, depth: number]> = { desk: [1, 0.6], chair: [0.45, 0.45], cabinet: [0.9, 0.45], shelf: [1, 0.35], bench: [1, 0.4] }
const EMPTY_CORRIDOR = 0.88

export const listCorners = ({ x, z }: Point): Corner[] => [-1, 1].flatMap((sideX) => [-1, 1].map((sideZ) => ({ x: x + sideX * QUARTER, z: z + sideZ * QUARTER, sideX, sideZ })))

function stand(model: Dressing, { x, z }: Point, yaw: number): Furnishing {
  const [width, depth] = sizes[model]
  const isTurned = Math.abs(Math.sin(yaw)) > 0.7
  const [halfX, halfZ] = isTurned ? [depth / 2, width / 2] : [width / 2, depth / 2]
  return { model, x, z, yaw, area: model === 'chair' ? null : { x0: x - halfX, z0: z - halfZ, x1: x + halfX, z1: z + halfZ } }
}

const againstWall = (model: Dressing, { x, z, sideX }: Corner) => stand(model, { x: x + sideX * (0.5 - sizes[model][1] / 2), z }, sideX < 0 ? EAST : WEST)

function setDesk(rng: Rng, { x, z }: Corner): Furnishing[] {
  const desk = stand('desk', { x, z: z - 0.15 }, 0)
  return rng() < 0.12 ? [desk] : [desk, stand('chair', { x: x + between(rng, -0.12, 0.12), z: z + 0.32 }, NORTH + between(rng, -0.4, 0.4))]
}

export function furnishCell(rng: Rng, kind: string, center: Point, isTaken: (corner: Corner) => boolean): Furnishing[] {
  const free = listCorners(center).filter((corner) => !isTaken(corner))
  if (kind === 'corridor') return rng() < EMPTY_CORRIDOR ? [] : free.slice(0, 1).map((corner) => stand('bench', { x: corner.x, z: corner.z + corner.sideZ * 0.3 }, corner.sideZ < 0 ? 0 : NORTH))
  if (kind === 'office' || kind === 'stairs') {
    const [first, second] = shuffled(rng, free)
    return [...(first ? [againstWall(pick(rng, ['cabinet', 'shelf'] as const), first)] : []), ...(second && kind === 'office' ? setDesk(rng, second) : [])]
  }
  return free.flatMap((corner) => (rng() < 0.12 ? [] : setDesk(rng, corner)))
}

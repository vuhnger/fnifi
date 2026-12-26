import { bearing, distance } from '../common/math.ts'
import { type PathCost } from '../map/grid.ts'
import { findPath } from '../map/nav.ts'
import type { Body, World } from '../map/world.ts'

export type Pursuer = Body & { path: Body[]; untilPath: number }

const PATH_EVERY = 0.6
const RADIUS = 0.3

export const createPursuer = (body: Body): Pursuer => ({ ...body, path: [], untilPath: 0 })

export function nextStep(pursuer: Pursuer, target: Body, dt: number, doorPenalty: PathCost['doorPenalty']): Body | undefined {
  pursuer.untilPath -= dt
  if (pursuer.untilPath <= 0) {
    pursuer.untilPath = PATH_EVERY
    pursuer.path = findPath(pursuer, target, { doorPenalty })?.slice(1) ?? []
  }
  while (pursuer.path.length > 1 && distance(pursuer, pursuer.path[0]) < RADIUS) pursuer.path.shift()
  return pursuer.path[0]
}

export function strideTowards(world: Pick<World, 'move'>, from: Body, target: Body, length: number) {
  const heading = bearing(from, target)
  return world.move(from, Math.sin(heading) * length, Math.cos(heading) * length, RADIUS)
}

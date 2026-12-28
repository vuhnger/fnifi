import { EAST, NORTH, WEST } from '../common/math.ts'
import { BAR, PIER, pubPosts } from '../map/pub.ts'
import type { Placement } from './sites.ts'

export const PUB = { floor: -1, room: 'escape' } as const

const GLASSES = { from: -10.1, spacing: 0.615, fromEdge: 0.13 }
const POST_RADIUS = 0.11
const [byStage, bySteps] = pubPosts

export const glassAt = (index: number): Placement => ({ ...PUB, kind: 'glass', x: BAR.x1 - GLASSES.fromEdge, z: GLASSES.from + index * GLASSES.spacing, yaw: EAST })

export const pubSwitches: readonly Placement[] = [
  { x: 115.3, z: -13.2, yaw: 0 },
  { x: 110.4, z: -2.4, yaw: NORTH },
  { x: 105.25, z: PIER.z1, yaw: 0 },
  { x: byStage.x + POST_RADIUS, z: byStage.z, yaw: EAST },
  { x: bySteps.x - POST_RADIUS, z: bySteps.z, yaw: WEST },
].map((spot) => ({ ...PUB, kind: 'switch', ...spot }))

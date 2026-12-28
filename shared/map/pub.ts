import { clamp } from '../common/math.ts'
import type { Rect } from './shapes.ts'

type Place = { x: number; z: number }

export const STAGE: Rect = { x0: 108, z0: -13.21, x1: 113, z1: -11.21 }
export const STAGE_HEIGHT = 0.18
export const BAR: Rect = { x0: 106, z0: -10.4, x1: 106.6, z1: -6.1 }
export const SHELVES: Rect = { x0: 104.39, z0: -10.4, x1: 104.89, z1: -6.1 }
export const PIER: Rect = { x0: 104.39, z0: -10.7, x1: 106.6, z1: -10.43 }
export const DJ_DESK: Rect = { x0: 105.3, z0: -12.7, x1: 106.4, z1: -12.1 }
export const FLIGHT_CASE: Rect = { x0: 104.45, z0: -11.75, x1: 105, z1: -10.8 }
export const BOOTH: Rect = { x0: 117.1, z0: -13.21, x1: 118.21, z1: -11.1 }
export const BOOTH_DESK: Rect = { x0: 117.12, z0: -13.03, x1: 117.62, z1: -11.28 }
export const DECK_SPREAD = 0.4
export const STEP_COUNT = 4
export const STEP_RISE = 0.38
export const STEP_DEPTH = 0.7
export const STEPS_TOP = STEP_COUNT * STEP_RISE
export const PUB_WINDOW = { sill: 1.74, head: 3.1 }
export const STEPS: Rect = { x0: 104.39, z0: BOOTH.z1, x1: 118.21, z1: -2.39 }
export const STEPS_EAST = STEPS.x1 - STEP_COUNT * STEP_DEPTH
export const STEPS_SOUTH = STEPS.z1 - STEP_COUNT * STEP_DEPTH
export const STEPS_GAP = { x0: 107.95, x1: 112 }
export const HANDRAIL: Rect = { x0: STEPS_EAST, z0: STEPS.z0 + 0.04, x1: STEPS.x1, z1: STEPS.z0 + 0.12 }
export const SCREEN: Place = { x: 110.7, z: -13.2 }
export const STAGE_DOOR: Place = { x: 114.4, z: -13.2 }
export const BAR_HEIGHT = 1.1
export const DESK_HEIGHT = 1.05
export const TABLE_HEIGHT = 0.74
export const RAIL_HEIGHT = 0.95

const PUB: Rect = { x0: 104.3, z0: -13.3, x1: 118.3, z1: -2.3 }
const EDGE = 0.25
const FACING_STAGE = Math.PI

export const pubFixtures: { area: Rect; height: number }[] = [
  { area: BAR, height: BAR_HEIGHT },
  { area: SHELVES, height: 3.2 },
  { area: PIER, height: 3.2 },
  { area: DJ_DESK, height: DESK_HEIGHT },
  { area: FLIGHT_CASE, height: 0.8 },
  { area: HANDRAIL, height: RAIL_HEIGHT },
  { area: BOOTH, height: 3.2 },
]

export const pubSteps: { area: Rect; top: number }[] = Array.from({ length: STEP_COUNT }, (_, step) => {
  const east = STEPS_EAST + step * STEP_DEPTH
  const south = STEPS_SOUTH + step * STEP_DEPTH
  return [
    { ...STEPS, x0: east },
    { ...STEPS, x0: STEPS_GAP.x1, z0: south, x1: east },
    { ...STEPS, z0: south, x1: STEPS_GAP.x0 },
  ].map((area) => ({ area, top: (step + 1) * STEP_RISE }))
}).flat()

export const pubTables: Place[] = [-9.4, -7.3].flatMap((z) => [108.3, 110.6, 112.9].map((x) => ({ x, z })))

export const pubChairs = pubTables
  .flatMap(({ x, z }) => [-0.32, 0.32].map((side) => ({ x: x + side, z: z + 0.62 })))
  .filter((_, index) => index % 9 !== 4)
  .map(({ x, z }, index) => ({ x, z: z + Math.sin(index * 5.1) * 0.05, yaw: FACING_STAGE + Math.sin(index * 2.7) * 0.07 }))

export const pubPosts: Place[] = [
  { x: 107.5, z: -10.6 },
  { x: 114.05, z: -6.2 },
]

export const pubLockers = [
  { x: 107.2, z: -12.88, yaw: 0 },
  { x: 116.4, z: -12.88, yaw: 0 },
]

export const pubSpots = [
  ...[-9.5, -8, -6.4].map((z) => ({ x: 106.3, z, y: BAR_HEIGHT })),
  ...[0, 2, 4, 5].map((index) => ({ x: pubTables[index].x + 0.2, z: pubTables[index].z, y: TABLE_HEIGHT })),
  { x: 105.8, z: -12.4, y: DESK_HEIGHT },
  { x: 108.6, z: -12.7, y: STAGE_HEIGHT },
  { x: 112.6, z: -12.6, y: STAGE_HEIGHT },
  { x: 105.45, z: -9.9, y: 0 },
  { x: 117.8, z: -10.5, y: STEPS_TOP },
  { x: 117.4, z: -2.8, y: STEPS_TOP },
]

const ramp = (inset: number) => clamp(inset / EDGE, 0, 1)

export function pubHeightAt(x: number, z: number) {
  if (x < PUB.x0 || x > PUB.x1 || z < PUB.z0 || z > PUB.z1) return 0
  const step = pubSteps.findLast(({ area }) => x > area.x0 && x < area.x1 && z > area.z0 && z < area.z1)
  return step ? step.top : ramp(Math.min(x - STAGE.x0, STAGE.x1 - x, STAGE.z1 - z)) * STAGE_HEIGHT
}

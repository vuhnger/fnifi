import { clamp } from './math.ts'
import type { Rect } from './shapes.ts'

type Place = { x: number; z: number }

export const STAGE: Rect = { x0: 108, z0: -13.21, x1: 113, z1: -11.21 }
export const STAGE_HEIGHT = 0.18
export const BAR: Rect = { x0: 106, z0: -10.4, x1: 106.6, z1: -4.9 }
export const SHELVES: Rect = { x0: 104.39, z0: -10.4, x1: 104.89, z1: -4.9 }
export const PIER: Rect = { x0: 104.39, z0: -10.7, x1: 106.6, z1: -10.43 }
export const DJ_DESK: Rect = { x0: 105.3, z0: -12.7, x1: 106.4, z1: -12.1 }
export const FLIGHT_CASE: Rect = { x0: 104.45, z0: -11.75, x1: 105, z1: -10.8 }
export const HANDRAIL: Rect = { x0: 116.55, z0: -10.6, x1: 116.65, z1: -8 }
export const BOOTH: Rect = { x0: 117.1, z0: -13.21, x1: 118.21, z1: -11.1 }
export const BOOTH_DESK: Rect = { x0: 117.12, z0: -13.03, x1: 117.62, z1: -11.28 }
export const DECK_SPREAD = 0.4
export const STEPS: Rect = { x0: 112.5, z0: -5.6, x1: 118.21, z1: -2.39 }
export const STEP_COUNT = 3
export const STEP_RISE = 0.42
export const STEP_DEPTH = (STEPS.z1 - STEPS.z0) / STEP_COUNT
export const STEPS_RAIL: Rect = { x0: 112.42, z0: STEPS.z0 + STEP_DEPTH, x1: 112.5, z1: -2.58 }
export const STEPS_BACK: Rect = { x0: 112.5, z0: -2.55, x1: 118.21, z1: -2.41 }
export const SCREEN: Place = { x: 110.7, z: -13.2 }
export const STAGE_DOOR: Place = { x: 114.4, z: -13.2 }
export const BAR_HEIGHT = 1.1
export const DESK_HEIGHT = 1.05
export const TABLE_HEIGHT = 0.74
export const RAIL_HEIGHT = 0.95
export const STEPS_BACK_HEIGHT = STEP_COUNT * STEP_RISE + 0.42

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
  { area: STEPS_RAIL, height: STEP_COUNT * STEP_RISE + RAIL_HEIGHT },
  { area: STEPS_BACK, height: STEPS_BACK_HEIGHT },
]

export const pubTables: Place[] = [-9.4, -7.3, -5.2]
  .flatMap((z) => [108.3, 110.6, 112.9, 115.2].map((x) => ({ x, z })))
  .filter(({ x, z }) => x < STEPS.x0 || z < STEPS.z0)

export const pubChairs = pubTables
  .flatMap(({ x, z }) => [-0.32, 0.32].map((side) => ({ x: x + side, z: z + 0.62 })))
  .filter((_, index) => index % 9 !== 4)
  .map(({ x, z }, index) => ({ x, z: z + Math.sin(index * 5.1) * 0.05, yaw: FACING_STAGE + Math.sin(index * 2.7) * 0.07 }))

export const pubPosts: Place[] = [
  { x: 107.5, z: -10.6 },
  { x: 114.05, z: -6.2 },
]

export const pubLockers = [
  { x: 104.81, z: -3, yaw: Math.PI / 2 },
  { x: 117.88, z: -6.6, yaw: -Math.PI / 2 },
]

export const pubSpots = [
  ...[-9.4, -7.2, -5.4].map((z) => ({ x: 106.3, z, y: BAR_HEIGHT })),
  ...[0, 3, 5, 8].map((index) => ({ x: pubTables[index].x + 0.2, z: pubTables[index].z, y: TABLE_HEIGHT })),
  { x: 105.8, z: -12.4, y: DESK_HEIGHT },
  { x: 108.6, z: -12.7, y: STAGE_HEIGHT },
  { x: 112.6, z: -12.6, y: STAGE_HEIGHT },
  { x: 105.45, z: -9.9, y: 0 },
  { x: 117.9, z: -10.8, y: 0 },
  { x: 117.4, z: -3.1, y: STEP_COUNT * STEP_RISE },
]

const ramp = (inset: number) => clamp(inset / EDGE, 0, 1)

export function pubHeightAt(x: number, z: number) {
  if (x < PUB.x0 || x > PUB.x1 || z < PUB.z0 || z > PUB.z1) return 0
  let height = ramp(Math.min(x - STAGE.x0, STAGE.x1 - x, STAGE.z1 - z)) * STAGE_HEIGHT
  if (x > STEPS.x0 && z > STEPS.z0) height += Math.min(STEP_COUNT, Math.ceil((z - STEPS.z0) / STEP_DEPTH)) * STEP_RISE
  return height
}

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
export const HANDRAIL: Rect = { x0: 116.55, z0: -12.1, x1: 116.65, z1: -8 }
export const SCREEN: Place = { x: 110.7, z: -13.2 }
export const STAGE_DOOR: Place = { x: 114.4, z: -13.2 }
export const BAR_HEIGHT = 1.1
export const DESK_HEIGHT = 1.05
export const TABLE_HEIGHT = 0.74

const STAGE_EDGE = 0.25
const FACING_STAGE = Math.PI

export const pubFixtures: { area: Rect; height: number }[] = [
  { area: BAR, height: BAR_HEIGHT },
  { area: SHELVES, height: 3.2 },
  { area: PIER, height: 3.2 },
  { area: DJ_DESK, height: DESK_HEIGHT },
  { area: FLIGHT_CASE, height: 0.8 },
  { area: HANDRAIL, height: 0.95 },
]

export const pubTables: Place[] = [-9.4, -7.3, -5.2].flatMap((z) => [108.3, 110.6, 112.9, 115.2].map((x) => ({ x, z })))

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
  { x: 117.88, z: -5.5, yaw: -Math.PI / 2 },
]

export const pubSpots = [
  ...[-9.4, -7.2, -5.4].map((z) => ({ x: 106.3, z, y: BAR_HEIGHT })),
  ...[0, 3, 5, 10].map((index) => ({ x: pubTables[index].x + 0.2, z: pubTables[index].z, y: TABLE_HEIGHT })),
  { x: 105.8, z: -12.4, y: DESK_HEIGHT },
  { x: 108.6, z: -12.7, y: STAGE_HEIGHT },
  { x: 112.6, z: -12.6, y: STAGE_HEIGHT },
  { x: 105.45, z: -9.9, y: 0 },
  { x: 117.5, z: -12.6, y: 0 },
  { x: 117.4, z: -3.1, y: 0 },
]

export function stageHeightAt(x: number, z: number) {
  const inset = Math.min(x - STAGE.x0, STAGE.x1 - x, STAGE.z1 - z)
  return clamp(inset / STAGE_EDGE, 0, 1) * STAGE_HEIGHT
}

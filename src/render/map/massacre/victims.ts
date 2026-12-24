import { FLOOR_HEIGHT, type Rect, WALL_THICKNESS, spiralCenter, spiralPoint, stairs } from '../../../../shared/map/building.ts'
import type { Body } from '../../../../shared/map/world.ts'
import type { PoseName } from '../../characters/corpse.ts'
import type { CharacterName } from '../../engine/assets.ts'
import type { Mark } from '../decor/scrawls.ts'

type Victim = { character: CharacterName; pose: PoseName; x: number; z: number; yaw: number; sheet?: Rect; pool: number }

export const VICTIM_FLOOR = -1

const covered = (character: CharacterName, x: number): Victim => ({ character, pose: 'supine', x, z: 13, yaw: Math.PI, sheet: { x0: x - 0.52, z0: 12.38, x1: x + 0.52, z1: 14.12 }, pool: 1.2 })

export const victims: Victim[] = [
  { character: 'student3', pose: 'slumped', x: 41.78, z: 4.7, yaw: Math.PI / 2, pool: 1.5 },
  { character: 'student1', pose: 'slumped', x: 44.6, z: 10.92, yaw: 0.1, pool: 1.8 },
  { character: 'student2', pose: 'supine', x: 47.15, z: 10.5, yaw: 0.12, pool: 2 },
  { character: 'student3', pose: 'prone', x: 49.6, z: 11.8, yaw: -Math.PI / 2, pool: 1.6 },
  { character: 'student1', pose: 'prone', x: 51.4, z: 12.1, yaw: 0, pool: 1.6 },
  { character: 'student4', pose: 'supine', x: 54.8, z: 10.8, yaw: 0, pool: 1.9 },
  { character: 'student4', pose: 'slumped', x: 58.2, z: 10.92, yaw: -0.15, pool: 1.6 },
  covered('student2', 59.05),
  covered('student1', 60.75),
  covered('student3', 62.45),
  { character: 'student3', pose: 'curled', x: 64.15, z: 10.2, yaw: 0.2, pool: 1.8 },
  { character: 'student2', pose: 'prone', x: 67.6, z: 11.4, yaw: -1.9, pool: 2 },
]

const STAIR_FOOT: Body = { floor: VICTIM_FLOOR, x: 43.6, z: 4 }

export const drags: [from: Body, to: Body][] = [
  [STAIR_FOOT, { floor: VICTIM_FLOOR, x: 54.8, z: 11.1 }],
  [{ ...STAIR_FOOT, x: 43 }, { floor: VICTIM_FLOOR, x: 60.75, z: 12 }],
  [{ floor: VICTIM_FLOOR, x: 71, z: 11.6 }, { floor: VICTIM_FLOOR, x: 64.15, z: 10.6 }],
]

const HANDS = [0, 1, 3]
const GRASPED_ENDS = [
  { x: 42.9, z: 10.7 }, { x: 44.6, z: 10.7 }, { x: 48, z: 10.7 }, { x: 54.8, z: 10.7 }, { x: 58.2, z: 10.7 }, { x: 65, z: 10.7 },
  { x: 46.3, z: 12.2 }, { x: 51.4, z: 12.2 }, { x: 53.1, z: 12.2 }, { x: 59.9, z: 12.2 }, { x: 63.3, z: 12.2 }, { x: 66.7, z: 12.2 },
]
const STAIR_PRINTS = 11
const LIFT = 0.006

const shelfPrints = (): Mark[] => GRASPED_ENDS.map(({ x, z }, index) => {
  const nz = z < 11.4 ? 1 : -1
  return { x, y: VICTIM_FLOOR * FLOOR_HEIGHT + 0.6 + ((index * 7) % 5) * 0.2, z: z + nz * LIFT, nx: 0, nz, size: 0.52, mark: HANDS[index % HANDS.length]! }
})

function stairPrints(): Mark[] {
  const stair = stairs.find(({ isSpiral }) => isSpiral)!
  const center = spiralCenter(stair)
  const wall = (stair.rect.x1 - stair.rect.x0) / 2 - WALL_THICKNESS / 2 - LIFT
  return Array.from({ length: STAIR_PRINTS }, (_, index) => {
    const progress = (index + 1.6) / (STAIR_PRINTS + 2)
    const point = spiralPoint(stair, progress, 1)
    const [dx, dz] = [point.x - center.x, point.z - center.z]
    const isBesideX = Math.abs(dx) > Math.abs(dz)
    const reach = wall / Math.max(Math.abs(dx), Math.abs(dz))
    const y = (stair.floor + progress) * FLOOR_HEIGHT + 1.15 + (index % 3) * 0.14
    return { x: center.x + dx * reach, y, z: center.z + dz * reach, nx: isBesideX ? -Math.sign(dx) : 0, nz: isBesideX ? 0 : -Math.sign(dz), size: 0.75, mark: HANDS[index % HANDS.length]! }
  }).filter(({ nz }) => nz >= 0)
}

export const handprints = () => [...shelfPrints(), ...stairPrints()]

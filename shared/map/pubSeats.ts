import { NORTH, WEST } from '../common/math.ts'
import type { Point } from './world.ts'
import { STEPS, STEPS_EAST, STEPS_GAP, STEPS_SOUTH, STEP_COUNT, STEP_DEPTH, STEP_RISE, pubChairs } from './pub.ts'

type PubSeat = Point & { y: number; yaw: number; stand: Point }

export const CHAIR_HEIGHT = 0.46
const BEHIND_CHAIR = 0.62
const SPACING = 0.66
const FROM_WALL = 0.42
const FROM_EDGE = 0.26

const spread = (from: number, to: number) => {
  const count = Math.floor((to - from - 2 * FROM_WALL) / SPACING) + 1
  return Array.from({ length: count }, (_, index) => from + FROM_WALL + index * SPACING)
}

const chairSeats = pubChairs.map(({ x, z, yaw }): PubSeat => ({ x, y: CHAIR_HEIGHT, z, yaw, stand: { x, z: z + BEHIND_CHAIR } }))

const stepSeats = Array.from({ length: STEP_COUNT }, (_, step) => {
  const y = (step + 1) * STEP_RISE
  const x = STEPS_EAST + step * STEP_DEPTH + FROM_EDGE
  const z = STEPS_SOUTH + step * STEP_DEPTH + FROM_EDGE
  return [
    ...spread(STEPS.z0, z).map((along): PubSeat => ({ x, y, z: along, yaw: WEST, stand: { x: x - STEP_DEPTH, z: along } })),
    ...[...spread(STEPS.x0, STEPS_GAP.x0), ...spread(STEPS_GAP.x1, x - FROM_EDGE)].map((along): PubSeat => ({ x: along, y, z, yaw: NORTH, stand: { x: along, z: z - STEP_DEPTH } })),
  ]
}).flat()

export const CHAIR_SEATS = chairSeats.length
export const pubSeats: readonly PubSeat[] = [...chairSeats, ...stepSeats]

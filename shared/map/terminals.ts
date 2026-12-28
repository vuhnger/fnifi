import { WEST } from '../common/math.ts'
import type { Floor } from './shapes.ts'
import { SPACE_FLOOR } from './universe.ts'

export const REPLICA_FLOOR = SPACE_FLOOR + 1
export const ROOM_DIGITS = 4
const DESK = { floor: 2, x: -17.92, yaw: WEST } as const

export const TELETYPE = { ...DESK, z: -19.35 }
export const TELETYPE_FRONT = { floor: DESK.floor, x: DESK.x - 1, z: TELETYPE.z }
export const CONSOLE = { ...DESK, z: -15.45 }
export const CONSOLE_SEAT = { x: DESK.x - 0.62, z: CONSOLE.z, yaw: -WEST, stand: { floor: DESK.floor, x: DESK.x - 1.35, z: CONSOLE.z } }

export const isInReplica = ({ floor }: { floor: Floor }) => floor === REPLICA_FLOOR

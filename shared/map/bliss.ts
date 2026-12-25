import { type Door, doors, roomAt, roomById } from './building.ts'
import type { Body } from './world.ts'

export const BLISS = roomById(2, 'bliss')
export const BLISS_DOOR: Door = doors.find((door) => door.floor === BLISS.floor && door.rooms.includes(BLISS.id))!
export const DOORSTEP: Body = { floor: BLISS_DOOR.floor, x: BLISS_DOOR.x, z: BLISS_DOOR.z + 1.1 }

export const isInBliss = ({ floor, x, z }: Body) => floor === BLISS.floor && roomAt(floor, x, z) === BLISS

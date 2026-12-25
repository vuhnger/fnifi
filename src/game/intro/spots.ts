import { MACHINE } from '../../../shared/map/building.ts'
import { lockers, props } from '../../../shared/map/furniture/furniture.ts'

export const DOOR = { x: 98.35, z: 19.5 }
export const MACHINE_FRONT = { x: MACHINE.x, z: MACHINE.z }
export const PHONE = props.find(({ model, room }) => model === 'phone' && room === 'reception')!
export const LOCKER = lockers.find(({ floor, x, yaw }) => floor === 0 && x > 80 && x < 81 && yaw === 0)!
export const STALKER = { x: 66, z: 15.6 }

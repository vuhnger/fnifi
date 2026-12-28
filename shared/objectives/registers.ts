import { type Room, roomAt, rooms } from '../map/building.ts'
import { type Prop, lockers, props } from '../map/furniture/furniture.ts'
import { memoize } from '../common/math.ts'
import { isWalkable } from '../map/grid.ts'
import { type Mount, type Placement, listSiteRooms, standAt } from './sites.ts'

const MIN_CHAIRS = 12
const EDGE = 0.12
const tops = { lectern: { aside: 0.3, height: 1.08 }, seminarTable: { aside: 0.48, height: 0.74 } } as const

type Register = { mount: Mount; height: number }

const createRoomFilter = (room: Room) => (thing: { floor: number; room: string }) => thing.floor === room.floor && thing.room === room.id

function layOn({ floor, x, z, room, model }: Prop): Register[] {
  if (model !== 'lectern' && model !== 'seminarTable') return []
  const { aside, height } = tops[model]
  return [Math.PI, 0]
    .map((yaw) => ({ mount: { floor, x: x - aside, z: z + Math.cos(yaw) * EDGE, yaw, room }, height }))
    .filter(({ mount }) => isWalkable(standAt(mount)))
    .slice(0, 1)
}

const registerIn = memoize((room: Room): Register | null => {
  const inside = props.filter(createRoomFilter(room))
  const isBigEnough = inside.some(({ model }) => model === 'seatRow') || inside.filter(({ model }) => model === 'chair').length >= MIN_CHAIRS
  if (!isBigEnough || !lockers.some(({ floor, x, z }) => roomAt(floor, x, z) === room)) return null
  const isTaught = (prop: Prop) => prop.model === 'lectern' || inside.some((other) => other.model === 'monitor' && other.x === prop.x && other.z === prop.z)
  return inside.filter(isTaught).flatMap(layOn)[0] ?? null
})

export const listRegisters = (night: number): Placement[] =>
  listSiteRooms('register', night).flatMap((room) => {
    const register = registerIn(room)
    return register ? [{ ...register.mount, kind: 'register' }] : []
  })

export const registerHeight = (site: { floor: number; room: string }) => {
  const room = rooms.find((entry) => entry.floor === site.floor && entry.id === site.room)
  return (room && registerIn(room)?.height) ?? tops.seminarTable.height
}

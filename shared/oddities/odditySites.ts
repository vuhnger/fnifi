import { type Door, type Floor, doors, roomAt, roomById, rooms } from '../map/building.ts'
import { type Prop, props } from '../map/furniture/furniture.ts'
import { bearing, distance } from '../common/math.ts'
import type { OddityKind, Seat, Site } from './oddity.ts'
import { createRng, shuffled } from '../common/rng.ts'
import type { Point } from '../map/world.ts'
import { isInTower } from '../map/tower.ts'

const SMALLEST_AUDIENCE = 9

const inFront = ({ x, z, yaw }: Point & { yaw: number }, side: number, distance: number): Point => ({
  x: x + Math.cos(yaw) * side + Math.sin(yaw) * distance,
  z: z - Math.sin(yaw) * side + Math.cos(yaw) * distance,
})

const inRoom = (room: string, floor: Floor, model: Prop['model']) => props.filter((prop) => prop.room === room && prop.floor === floor && prop.model === model)
const doorsOf = (floor: Floor, room: string) => doors.filter((door) => door.floor === floor && door.rooms.includes(room))
const lectureHalls = rooms.filter((room) => (room.kind === 'seminar' || room.kind === 'auditorium') && props.some((prop) => prop.room === room.id && prop.floor === room.floor && (prop.model === 'whiteboard' || prop.model === 'board')))

export function seatsOf(floor: Floor, room: string): Seat[] {
  const chairs = inRoom(room, floor, 'chair').map(({ x, z, yaw }) => ({ x, z, yaw }))
  const benches = inRoom(room, floor, 'seatRow').flatMap((row) => Array.from({ length: 5 }, (_, seat) => ({ ...inFront(row, seat * 0.64 - 1.28, 0.2), yaw: row.yaw + Math.PI })))
  return [...chairs, ...benches]
}

export function lectureSeats(floor: Floor, room: string, id: number): Seat[] {
  const rng = createRng(id * 7919 + room.length)
  const entrances = doorsOf(floor, room)
  const free = seatsOf(floor, room).filter((seat) => entrances.every((door) => distance(door, seat) > 2.8))
  return shuffled(rng, free).slice(0, Math.min(26, Math.ceil(free.length * 0.62)))
}

export function doorInto(floor: Floor, room: string): Door | null {
  const outward = (door: Door) => door.rooms.some((id) => id !== room && ['corridor', 'lounge'].includes(roomById(floor, id)?.kind))
  const entrances = doorsOf(floor, room)
  return entrances.find(outward) ?? entrances[0] ?? null
}

const siteOf = (prop: Prop, variant = 0): Site => ({ floor: prop.floor, x: prop.x, z: prop.z, yaw: prop.yaw, room: prop.room, variant })

function liftSites(): Site[] {
  return rooms.filter((room) => room.kind === 'shaft' && !isInTower(room)).flatMap(({ floor, rects: [{ x0, x1, z1 }] }) => {
    const x = (x0 + x1) / 2
    const z = z1 + 0.12
    const room = roomAt(floor, x, z)
    return room ? [{ floor, x, z, yaw: 0, room: room.id, variant: 0 }] : []
  })
}

function boardSites(front: number): Site[] {
  return lectureHalls.flatMap((room) => {
    const board = inRoom(room.id, room.floor, 'board')[0] ?? inRoom(room.id, room.floor, 'whiteboard')[0]
    return board ? [{ floor: room.floor, ...inFront(board, 0, front), yaw: board.yaw, room: room.id, variant: 0 }] : []
  })
}

function chairSites(): Site[] {
  return lectureHalls.flatMap((room) => {
    const chairs = inRoom(room.id, room.floor, 'chair')
    const door = doorInto(room.floor, room.id)
    if (chairs.length < 8 || !door) return []
    const middle = chairs.reduce((best, chair) => {
      const spread = (from: Prop) => chairs.reduce((sum, other) => sum + distance(from, other), 0)
      return spread(chair) < spread(best) ? chair : best
    })
    return [{ floor: room.floor, x: middle.x, z: middle.z, yaw: bearing(middle, door), room: room.id, variant: 0 }]
  })
}

export const sites: Record<Exclude<OddityKind, 'robot' | 'steps'>, Site[]> = {
  lecture: boardSites(0.62).filter((site) => lectureSeats(site.floor, site.room, 0).length >= SMALLEST_AUDIENCE).map((site) => ({ ...site, yaw: site.yaw + Math.PI })),
  printer: props.filter((prop) => prop.model === 'printer').map((prop) => siteOf(prop)),
  coffee: rooms.flatMap((room) => inRoom(room.id, room.floor, 'kitchenCounter').slice(0, 1)).map((prop) => siteOf(prop)),
  lift: liftSites(),
  projector: boardSites(0.2).filter((site) => inRoom(site.room, site.floor, 'projector').length > 0),
  chairs: chairSites(),
  sleeper: [
    ...props.filter((prop) => prop.model === 'sofa' || prop.model === 'longSofa').map((prop) => siteOf(prop)),
    ...props.filter((prop) => prop.model === 'chair' && roomById(prop.floor, prop.room)?.kind === 'terminal').map((prop) => siteOf(prop, 1)),
  ],
}

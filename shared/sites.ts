import { type Door, type Floor, type Room, type RoomKind, MACHINE, START, WALL_THICKNESS, doors, roomAt, rooms, walls } from './building.ts'
import { lockers, props } from './furniture.ts'
import { memoize } from './math.ts'
import { distancesFrom, isOpenOn, isWalkable, regionFrom } from './nav.ts'
import { type Rng, pick, shuffled } from './rng.ts'
import { BREAKER, REACH } from './rules.ts'
import type { SiteKind } from './state.ts'
import type { Body } from './world.ts'

export type Mount = Body & { yaw: number; room: string }
export type Placement = Mount & { kind: SiteKind }

const STAND = 0.75
const SAMPLE = 0.5
const MARGIN = 0.6
const MOUNTS_PER_ROOM = 3
const wideProps: Record<string, number> = { whiteboard: 1.9, screen: 2.1, board: 4.2, clock: 0.5, extinguisher: 0.6, fixture: 1.9 }

export const siteRooms: Record<SiteKind, readonly RoomKind[]> = {
  switch: ['seminar', 'kitchen', 'wardrobe', 'office', 'print', 'terminal', 'technical', 'storage', 'archive'],
  clock: ['seminar', 'lounge', 'library', 'canteen', 'office', 'terminal', 'pub'],
  terminal: ['terminal', 'office', 'library'],
  keypad: ['seminar', 'kitchen', 'canteen', 'print', 'storage'],
  release: ['lounge', 'office', 'print', 'wardrobe', 'terminal', 'technical'],
  safe: ['group', 'seminar', 'kitchen', 'pub', 'storage'],
  crank: ['seminar', 'lounge', 'wardrobe', 'print', 'library', 'terminal', 'canteen', 'technical', 'archive'],
  phone: ['group', 'lounge', 'office', 'wardrobe', 'pub', 'archive'],
}

const ahead = (mount: Body & { yaw: number }, distance: number): Body => ({
  floor: mount.floor,
  x: mount.x + Math.sin(mount.yaw) * distance,
  z: mount.z + Math.cos(mount.yaw) * distance,
})

export const standAt = (mount: Body & { yaw: number }) => ahead(mount, STAND)

export const canUse = (body: Body, site: Body & { room: string }) =>
  body.floor === site.floor && Math.hypot(body.x - site.x, body.z - site.z) <= REACH && roomAt(body.floor, body.x, body.z)?.id === site.room

function crowded(mount: Mount) {
  const within = (other: { floor: Floor; x: number; z: number }, distance: number) => other.floor === mount.floor && Math.hypot(other.x - mount.x, other.z - mount.z) < distance
  return (
    doors.some((door) => within(door, door.width / 2 + 0.7)) ||
    lockers.some((locker) => within(locker, 1.1)) ||
    props.some((prop) => !prop.collider && within(prop, wideProps[prop.model] ?? 0)) ||
    props.some(({ floor, collider }) => collider && floor === mount.floor && mount.x > collider.x0 - 0.2 && mount.x < collider.x1 + 0.2 && mount.z > collider.z0 - 0.2 && mount.z < collider.z1 + 0.2) ||
    within(MACHINE, 2.5) ||
    within(BREAKER, 2)
  )
}

export const mountsIn = memoize((room: Room): Mount[] => {
  const found: Mount[] = []
  for (const wall of walls) {
    if (wall.floor !== room.floor || wall.kind !== 'plaster' || !wall.rooms.includes(room.id)) continue
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1)
    const along = { x: (wall.x2 - wall.x1) / length, z: (wall.z2 - wall.z1) / length }
    for (let at = MARGIN; at <= length - MARGIN; at += SAMPLE) {
      for (const side of [1, -1]) {
        const yaw = Math.atan2(-along.z * side, along.x * side)
        const middle = { floor: room.floor, x: wall.x1 + along.x * at, z: wall.z1 + along.z * at, yaw }
        const mount = { ...ahead(middle, WALL_THICKNESS / 2 + 0.02), yaw, room: room.id }
        const stand = standAt(mount)
        if (roomAt(room.floor, stand.x, stand.z) === room && isWalkable(stand) && !crowded(mount)) found.push(mount)
      }
    }
  }
  const spread = Math.max(1, found.length / MOUNTS_PER_ROOM)
  return Array.from({ length: Math.min(MOUNTS_PER_ROOM, found.length) }, (_, index) => found[Math.floor((index + 0.5) * spread)])
})

const roomsOn = memoize((night: number) => rooms.filter((room) => mountsIn(room).length > 0 && mountsIn(room).every((mount) => isOpenOn(night, standAt(mount)))))

export const roomsFor = (kind: SiteKind, night: number) => roomsOn(night).filter((room) => siteRooms[kind].includes(room.kind) && (kind !== 'safe' || sealable(room)))

const distancesOf = memoize((room: Room) => distancesFrom(standAt(mountsIn(room)[0])))
const roomOf = (site: { floor: Floor; room: string }) => rooms.find((room) => room.floor === site.floor && room.id === site.room)!

export const walkFrom = (site: { floor: Floor; room: string }, to: Body) => distancesOf(roomOf(site))(to)
export const roomPreparations = rooms.map((room) => () => {
  if (mountsIn(room).length > 0) distancesOf(room)
})
export const walkBetween = (a: Mount, b: Mount) => walkFrom(a, standAt(b))

export const doorsOf = (site: { floor: Floor; room: string }): Door[] => doors.filter((door) => door.floor === site.floor && door.rooms.includes(site.room))

const sealable = memoize((room: Room) => {
  const own = new Set(doorsOf({ floor: room.floor, room: room.id }).map((door) => door.id))
  if (own.size === 0) return false
  const outside = regionFrom(START, { doorPenalty: (door) => (own.has(door) ? Infinity : 0) })
  return rooms.every((other) => mountsIn(other).every((mount) => outside(standAt(mount)) === (other !== room)))
})

export function place(rng: Rng, kind: SiteKind, night: number, fits: (mount: Mount) => boolean): Placement | null {
  for (const room of shuffled(rng, roomsFor(kind, night))) {
    const mount = pick(rng, mountsIn(room))
    if (fits(mount)) return { ...mount, kind }
  }
  return null
}

export function placeApart(rng: Rng, kinds: readonly SiteKind[], night: number, apart: number): Placement[] | null {
  for (let attempt = 0; attempt < 6; attempt++) {
    const chosen: Placement[] = []
    for (const kind of kinds) {
      const next = place(rng, kind, night, (mount) => chosen.every((other) => walkBetween(other, mount) >= apart))
      if (!next) break
      chosen.push(next)
    }
    if (chosen.length === kinds.length) return chosen
  }
  return null
}

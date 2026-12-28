import { type Door, type Floor, type Room, type RoomKind, MACHINES, START, WALL_THICKNESS, descents, doors, isUndergroundRoom, passages, roomAt, rooms, walls, measureWall } from '../map/building.ts'
import { lockers, props } from '../map/furniture/furniture.ts'
import { distance, memoize, pointAhead } from '../common/math.ts'
import { isWalkable } from '../map/grid.ts'
import { LAST_OPENING, measureDistances, isOpenOn, createRegion } from '../map/nav.ts'
import { STAGE_HEIGHT, pubHeightAt } from '../map/pub.ts'
import { type Rng, pick, shuffled } from '../common/rng.ts'
import { BREAKER, REACH } from '../game/rules.ts'
import type { SiteKind, SiteView } from '../game/state.ts'
import { BLISS } from '../map/bliss.ts'
import { isHighInTower } from '../map/tower.ts'
import type { Body } from '../map/world.ts'

export type Mount = Body & { yaw: number; room: string }
export type Placement = Mount & { kind: SiteKind }

const destinations = {
  libraryBasement: ({ id }: Room) => id === 'archive',
  tower: isHighInTower,
}
export type Destination = keyof typeof destinations

const STAND = 0.75
const SAMPLE = 0.5
const MARGIN = 0.6
const MOUNTS_PER_ROOM = 3
const CELLS_PER_STEP = 5000
const wideProps: Record<string, number> = { whiteboard: 1.9, screen: 2.1, board: 4.2, clock: 0.5, extinguisher: 0.6, fixture: 1.9 }

export type PlacedKind = Exclude<SiteKind, 'protocol'>

export const siteRooms: Record<PlacedKind, readonly RoomKind[]> = {
  switch: ['seminar', 'kitchen', 'wardrobe', 'office', 'print', 'terminal', 'technical', 'storage', 'archive', 'server'],
  clock: ['seminar', 'lounge', 'library', 'canteen', 'office', 'terminal', 'pub', 'dining', 'exam', 'master', 'archive'],
  terminal: ['terminal', 'office', 'library', 'server', 'lab', 'master', 'archive'],
  keypad: ['seminar', 'kitchen', 'canteen', 'print', 'storage', 'dining', 'lab'],
  release: ['lounge', 'office', 'print', 'wardrobe', 'terminal', 'technical', 'server', 'lab'],
  safe: ['group', 'seminar', 'kitchen', 'pub', 'storage'],
  crank: ['seminar', 'lounge', 'wardrobe', 'print', 'library', 'terminal', 'canteen', 'technical', 'archive', 'server', 'exam'],
  phone: ['group', 'lounge', 'office', 'wardrobe', 'pub', 'archive', 'dining', 'exam', 'master'],
  load: ['storage', 'archive', 'technical', 'office', 'print', 'wardrobe', 'master'],
  desk: ['terminal', 'server', 'lab', 'seminar', 'office', 'exam'],
  register: ['auditorium', 'seminar'],
  seat: ['seminar', 'auditorium'],
  glass: ['pub'],
  page: ['seminar', 'lounge', 'office', 'print', 'terminal', 'library', 'canteen', 'kitchen', 'archive', 'exam', 'master'],
  tray: ['seminar'],
}

export const ahead = (mount: Body & { yaw: number }, metres: number): Body => ({ floor: mount.floor, ...pointAhead(mount, mount.yaw, metres) })

export const standAt = (mount: Body & { yaw: number }) => ahead(mount, STAND)

export const canUse = (body: Body, site: Body & { room: string }) =>
  body.floor === site.floor && distance(body, site) <= REACH && roomAt(body.floor, body.x, body.z)?.id === site.room

export const isCarriedLoad = ({ kind, state }: Pick<SiteView, 'kind' | 'state'>) => kind === 'load' && state === 'engaged'

const fittingsOn = memoize((floor: Floor) => {
  const isHere = (fitting: { floor: Floor }) => fitting.floor === floor
  return {
    passages: passages.filter(isHere),
    lockers: lockers.filter(isHere),
    hung: props.filter((prop) => isHere(prop) && !prop.collider && prop.model in wideProps),
    colliders: props.filter(isHere).flatMap(({ collider }) => collider ?? []),
    walls: walls.filter((wall) => isHere(wall) && wall.kind === 'plaster'),
  }
})

function crowded(mount: Mount) {
  const within = (other: { floor: Floor; x: number; z: number }, limit: number) => other.floor === mount.floor && distance(other, mount) < limit
  const near = fittingsOn(mount.floor)
  return (
    near.passages.some((door) => within(door, door.width / 2 + 0.7)) ||
    near.lockers.some((locker) => within(locker, 1.1)) ||
    near.hung.some((prop) => within(prop, wideProps[prop.model])) ||
    near.colliders.some((collider) => mount.x > collider.x0 - 0.2 && mount.x < collider.x1 + 0.2 && mount.z > collider.z0 - 0.2 && mount.z < collider.z1 + 0.2) ||
    (mount.floor < 0 && pubHeightAt(mount.x, mount.z) > STAGE_HEIGHT) ||
    MACHINES.some((machine) => within(machine, 2.5)) ||
    within(BREAKER, 2)
  )
}

export const mountsIn = memoize((room: Room): Mount[] => {
  const found: Mount[] = []
  for (const wall of fittingsOn(room.floor).walls) {
    if (!wall.rooms.includes(room.id)) continue
    const length = measureWall(wall)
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

const roomsOn = memoize((night: number) => rooms.filter((room) => room !== BLISS && mountsIn(room).length > 0 && mountsIn(room).every((mount) => isOpenOn(night, standAt(mount)))))

export const listSiteRooms = (kind: PlacedKind, night: number, destination: Destination | null = null) =>
  roomsOn(Math.min(night, LAST_OPENING)).filter((room) => siteRooms[kind].includes(room.kind) && (kind !== 'safe' || sealable(room)) && (!destination || destinations[destination](room, night)))

const distancesOf = memoize((room: Room) => measureDistances(standAt(mountsIn(room)[0])))
const getSiteRoom = (site: { floor: Floor; room: string }) => rooms.find((room) => room.floor === site.floor && room.id === site.room)!

export const measureWalk = (site: { floor: Floor; room: string }, to: Body) => distancesOf(getSiteRoom(site)).to(to)
export const walkBetween = (a: Mount, b: Mount) => measureWalk(a, standAt(b))

export const listSiteDoors = (site: { floor: Floor; room: string }): Door[] => doors.filter((door) => door.floor === site.floor && door.rooms.includes(site.room))

const sealable = memoize((room: Room) => {
  const own = new Set(listSiteDoors({ floor: room.floor, room: room.id }).map((door) => door.id))
  if (own.size === 0) return false
  const outside = createRegion(START, { doorPenalty: (door) => (own.has(door) || descents.includes(door) ? Infinity : 0) })
  return rooms.every((other) => isUndergroundRoom(other) || mountsIn(other).every((mount) => outside(standAt(mount)) === (other !== room)))
})

export function* prepareSites() {
  for (const room of rooms) yield mountsIn(room)
  for (let night = 1; night <= LAST_OPENING; night++) yield roomsOn(night)
  for (const room of roomsOn(LAST_OPENING)) {
    if (siteRooms.safe.includes(room.kind)) yield sealable(room)
    if (!Object.values(siteRooms).some((kinds) => kinds.includes(room.kind))) continue
    while (!distancesOf(room).settle(CELLS_PER_STEP)) yield room
  }
}

export function place(rng: Rng, kind: PlacedKind, night: number, fits: (mount: Mount) => boolean, destination: Destination | null = null): Placement | null {
  for (const room of shuffled(rng, listSiteRooms(kind, night, destination))) {
    const mount = pick(rng, mountsIn(room))
    if (fits(mount)) return { ...mount, kind }
  }
  return null
}

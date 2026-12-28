import type { Arrangement } from './arrangements.ts'
import { breaches, doors, isSolid, rooms } from '../building.ts'
import { props, spots } from './furniture.ts'
import type { Watcher } from '../../oddities/glimpse.ts'
import { distance } from '../../common/math.ts'
import { isWalkable } from '../grid.ts'
import { overlaps } from './placement.ts'
import { Restless } from './restless.ts'
import { createRng, pick, shuffled } from '../../common/rng.ts'
import type { Room, RoomKind } from '../shapes.ts'
import type { Body } from '../world.ts'

export const floorKinds = ['candles', 'books', 'shoes', 'shirts', 'balloons', 'fir', 'clocks', 'papers', 'bedding'] as const
export type FloorKind = (typeof floorKinds)[number]
type Reaction = { last: number; interval?: number }

const reactions: Record<FloorKind, Reaction> = {
  candles: { last: 14, interval: 0.13 },
  books: { last: 31, interval: 0.055 },
  balloons: { last: 3, interval: 0.9 },
  fir: { last: 3, interval: 1.1 },
  clocks: { last: 10, interval: 0.16 },
  shoes: { last: 3 },
  shirts: { last: 3 },
  papers: { last: 3 },
  bedding: { last: 3 },
}

const SEED = 0x51f7
const ROOMS = new Set<RoomKind>(['group', 'seminar', 'office', 'storage', 'terminal', 'lounge', 'library', 'archive', 'print', 'wardrobe'])
const RADIUS = 0.8
const ROOM_FOR_DOOR = 1.8
const ROOM_FOR_ITEM = 1
const GRID = 0.4
const NEAR = 2.7
const SIGHT = 9
const AMOUNT = { least: 7, perNight: 2 }

const openings = [...doors, ...breaches]

function listFreePlaces(room: Room): Body[] {
  const { floor } = room
  const furniture = props.flatMap((prop) => (prop.floor === floor && prop.collider ? [prop.collider] : []))
  const isFree = (place: Body) =>
    isWalkable(place) &&
    !furniture.some((area) => overlaps({ x0: place.x, x1: place.x, z0: place.z, z1: place.z }, area, RADIUS)) &&
    openings.every((opening) => opening.floor !== floor || distance(opening, place) > ROOM_FOR_DOOR) &&
    spots.every((spot) => spot.floor !== floor || distance(spot, place) > ROOM_FOR_ITEM)
  return room.rects
    .flatMap(({ x0, x1, z0, z1 }) =>
      Array.from({ length: Math.max(0, Math.floor((x1 - x0 - 2 * RADIUS) / GRID) + 1) }, (_, i) =>
        Array.from({ length: Math.max(0, Math.floor((z1 - z0 - 2 * RADIUS) / GRID) + 1) }, (_, j) => ({ floor, x: x0 + RADIUS + i * GRID, z: z0 + RADIUS + j * GRID })),
      ).flat(),
    )
    .filter(isFree)
}

const free = rooms.filter((room) => ROOMS.has(room.kind) && !isSolid(room)).map(listFreePlaces).filter((places) => places.length > 0)

export function planFloorArrangements(variant: number, night: number): Arrangement<FloorKind>[] {
  const rng = createRng(variant ^ SEED)
  const kinds = shuffled(rng, floorKinds)
  return shuffled(rng, free)
    .slice(0, AMOUNT.least + AMOUNT.perNight * night)
    .map((places, index) => ({ kind: kinds[index % kinds.length]!, seed: Math.floor(rng() * 1e9), y: 0, ...pick(rng, places) }))
}

class Startled {
  turned = 0
  private seconds = 0
  private readonly place: Body
  private readonly last: number
  private readonly interval: number

  constructor(place: Body, last: number, interval: number) {
    this.place = place
    this.last = last
    this.interval = interval
  }

  update(dt: number, watchers: readonly Watcher[]) {
    if (this.seconds === 0 && !watchers.some((watcher) => watcher.floor === this.place.floor && distance(watcher, this.place) < NEAR)) return
    this.seconds += dt
    this.turned = Math.min(this.last, Math.ceil(this.seconds / this.interval))
  }
}

export const getLastStep = (kind: FloorKind) => reactions[kind].last

export function startle(place: Body & { kind: FloorKind }) {
  const { last, interval } = reactions[place.kind]
  return interval ? new Startled(place, last, interval) : new Restless({ floor: place.floor, sight: SIGHT, pointsAt: () => [place] }, 0, last)
}

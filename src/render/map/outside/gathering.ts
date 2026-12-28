import { roomAt, type Wall, walls, measureWall } from '../../../../shared/map/building.ts'
import { distance } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng, pick } from '../../../../shared/common/rng.ts'
import type { Point } from '../../../../shared/map/world.ts'

export type Onlooker = Point & { yaw: number; height: number }

const SEED = 6151
const CROWDS: { people: number; gap: [near: number, far: number]; tall: number }[] = [
  { people: 0, gap: [0, 0], tall: 0 },
  { people: 4, gap: [9, 15], tall: 0 },
  { people: 10, gap: [5, 11], tall: 0 },
  { people: 18, gap: [2.4, 7], tall: 0 },
  { people: 28, gap: [0.9, 3.6], tall: 0.12 },
  { people: 36, gap: [0.45, 1.9], tall: 0.2 },
  { people: 42, gap: [0.45, 1.5], tall: 0.3 },
  { people: 48, gap: [0.45, 1.4], tall: 0.4 },
]
export const MOST_ONLOOKERS = Math.max(...CROWDS.map(({ people }) => people))
const SPOTS_PER_PERSON = 3
const TRIES = 40
const ELBOW_ROOM = 0.7
const WALL_ROOM = 0.42
const ENTRANCE_ROOM = 5
const TALLEST = [2, 2.5] as const

const facades = walls.filter(({ floor, kind, rooms }) => floor === 0 && (kind === 'glass' || kind === 'window') && rooms.includes(''))
const outerWalls = walls.filter(({ floor, rooms }) => floor === 0 && rooms.includes(''))
const entrances = walls.filter(({ kind }) => kind === 'entrance')
const fronts = facades.flatMap((wall) => Array.from({ length: Math.ceil(measureWall(wall)) }, () => wall))

const measureWallDistance = ({ x1, z1, x2, z2 }: Wall, { x, z }: Point) =>
  Math.hypot(Math.max(Math.min(x1, x2) - x, 0, x - Math.max(x1, x2)), Math.max(Math.min(z1, z2) - z, 0, z - Math.max(z1, z2)))

export const isOutdoors = (spot: Point) => !roomAt(0, spot.x, spot.z) && outerWalls.every((wall) => measureWallDistance(wall, spot) > WALL_ROOM) && entrances.every((wall) => measureWallDistance(wall, spot) > ENTRANCE_ROOM)

export function chooseFront(rng: Rng, gap: readonly [near: number, far: number]) {
  const { x1, z1, x2, z2, rooms } = pick(rng, fronts)
  const along = rng()
  const away = between(rng, ...gap) * (rooms[0] ? 1 : -1)
  const [x, z] = [x1 + (x2 - x1) * along, z1 + (z2 - z1) * along]
  return z1 === z2 ? { x, z: z + away, yaw: Math.atan2(0, -away) } : { x: x + away, z, yaw: Math.atan2(-away, 0) }
}

const chooseHeight = (rng: Rng, tall: number) => (rng() < tall ? between(rng, ...TALLEST) : between(rng, 0.94, 1.06))

export function gather(night: number) {
  const crowd = CROWDS[night - 1]!
  const rng = createRng(SEED + night)
  const spots: Onlooker[] = []
  for (let attempt = 0; attempt < crowd.people * TRIES && spots.length < crowd.people * SPOTS_PER_PERSON; attempt++) {
    const spot = { ...chooseFront(rng, crowd.gap), height: chooseHeight(rng, crowd.tall) }
    if (isOutdoors(spot) && spots.every((other) => distance(other, spot) > ELBOW_ROOM)) spots.push(spot)
  }
  return { people: crowd.people, spots }
}

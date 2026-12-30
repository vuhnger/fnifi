import { type Floor, breaches, descents, doors, roomById, stairs } from '../map/building.ts'
import { props } from '../map/furniture/furniture.ts'
import { closedWays, doorAt, gridLine, isWalkable } from '../map/grid.ts'
import { findPath, createRegion } from '../map/nav.ts'
import { type Rng, shuffled } from '../common/rng.ts'
import type { Body, Shutter } from '../map/world.ts'

export type Side = 0 | 1
export type Cut = { shutters: Shutter[]; doors: number[]; sideOf: (body: Body) => Side }

type FloorCut = { shutter: Shutter; doors: number[]; ends: [Body, Body] }

const CORRIDORS = [
  { floor: 0, id: 'corridor0' },
  { floor: 1, id: 'corridor1' },
]
const SPACING = 2
const STAIR_CLEARANCE = 2
const END = 1.5

const between = [stairs[0].rect.x1 + STAIR_CLEARANCE, stairs[1].rect.x0 - STAIR_CLEARANCE] as const
const UNDERPASS = [roomById(-1, 'spiral').rects[0].x0, roomById(-1, 'archiveLanding').rects[0].x1] as const
const positions = Array.from({ length: Math.floor((between[1] - between[0]) / SPACING) }, (_, index) => gridLine(between[0] + index * SPACING))
const known = new Map<string, FloorCut | null>()

function spanAt(floor: Floor, id: string, x: number) {
  const across = roomById(floor, id).rects.filter((rect) => rect.x0 < x - END && rect.x1 > x + END)
  if (across.length === 0) return null
  return { z1: Math.min(...across.map((rect) => rect.z0)), z2: Math.max(...across.map((rect) => rect.z1)) }
}

function severAt(floor: Floor, id: string, x: number): FloorCut | null {
  const span = spanAt(floor, id, x)
  if (!span || (floor === 0 && x > UNDERPASS[0] && x < UNDERPASS[1])) return null
  const shutter: Shutter = { floor, x1: x, x2: x, ...span }
  const inSpan = (z: number, margin: number) => z > span.z1 - margin && z < span.z2 + margin
  if (doors.some((door) => door.floor === floor && inSpan(door.z, 0.5) && Math.abs(door.x - x) < door.width / 2 + 0.8)) return null
  if (props.some(({ floor: on, collider }) => on === floor && collider && collider.x0 < x + 0.3 && collider.x1 > x - 0.3 && inSpan((collider.z0 + collider.z1) / 2, 0))) return null
  const middle = (span.z1 + span.z2) / 2
  const ends: [Body, Body] = [
    { floor, x: x - END, z: middle },
    { floor, x: x + END, z: middle },
  ]
  if (!ends.every(isWalkable)) return null
  const shut = new Set<number>()
  for (;;) {
    const barriers = { doorPenalty: (door: number) => (shut.has(door) ? Infinity : closedWays(door)), shutters: [shutter], stairs: false }
    const path = findPath(ends[0], ends[1], barriers)
    if (!path) return { shutter, doors: [...shut], ends }
    const crossed = [...new Set(path.map(doorAt))].filter((door) => door >= 0)
    if (crossed.length === 0) return null
    crossed.sort((a, b) => Math.abs(doors[a].x - x) - Math.abs(doors[b].x - x))
    shut.add(crossed[0])
  }
}

function cutAt({ floor, id }: (typeof CORRIDORS)[number], x: number) {
  const key = `${floor}:${x}`
  if (!known.has(key)) known.set(key, severAt(floor, id, x))
  return known.get(key)!
}

export const cutPreparations = CORRIDORS.flatMap((corridor) => positions.map((x) => () => void cutAt(corridor, x)))

export function chooseCut(rng: Rng, locks: readonly boolean[]): Cut | null {
  const cuts: FloorCut[] = []
  for (const corridor of CORRIDORS) {
    for (const x of shuffled(rng, positions)) {
      const cut = cutAt(corridor, x)
      if (!cut) continue
      cuts.push(cut)
      break
    }
  }
  if (cuts.length < 2) return null
  const shutters = cuts.map((cut) => cut.shutter)
  const shut = new Set(cuts.flatMap((cut) => cut.doors))
  const [start, end] = cuts[0].ends
  const barriers = { doorPenalty: (door: number) => (shut.has(door) || locks[door] || descents.includes(door) ? Infinity : 0), shutters }
  const west = createRegion(start, barriers)
  if (cuts.some((cut) => !west(cut.ends[0]) || west(cut.ends[1]))) return null
  const easternBreaches = breaches.filter((breach) => !locks[breach.id] && !west(breach))
  if (easternBreaches.length > 0 && !easternBreaches.every(createRegion(end, barriers))) return null
  return { shutters, doors: [...shut], sideOf: (body) => (west(body) ? 0 : 1) }
}

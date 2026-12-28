import { SWIM } from '../../../shared/game/rules.ts'
import { type PlayerView, type Snapshot, finaleStages } from '../../../shared/game/state.ts'
import { closest } from '../../../shared/common/math.ts'
import { ENTRY, POND_FLOOR, type WaterPoint, SURFACE, findRoute, gripSpots, isInPond, routeLength, pockets, valveSpots } from '../../../shared/map/pond.ts'
import type { GoalKind, Guide, Rescue, Way } from './guide.ts'
import { needsHelp } from './guide.ts'

const BREATHLESS = 0.32
const IN_USE = 12
const GRIP_DISTANCE = 4
const FULL = 0.25

const top: WaterPoint = { x: ENTRY.x, y: SURFACE, z: ENTRY.z }
const onFloor = ({ x, z }: WaterPoint) => ({ floor: POND_FLOOR, x, z })

function findWay(from: WaterPoint, places: readonly (WaterPoint & { cost?: number })[]): Way | null {
  const routes = places.map((place) => {
    const path = findRoute(from, place)
    return { place, path, distance: routeLength(from, path) }
  })
  const best = closest(routes, ({ place, distance }) => distance + (place.cost ?? 0))
  if (!best) return null
  return { room: '', place: onFloor(best.place), path: best.path.map(onFloor), distance: best.distance, ahead: onFloor(best.path[0]), climb: best.path[0].y - from.y }
}

const airSpots = ({ pockets: left }: NonNullable<Snapshot['dive']>) => [top, ...pockets.flatMap((pocket, index) => (left[index] > FULL ? [{ ...pocket, y: pocket.y - SWIM.radius }] : []))]

function listPlaces({ dive, finale }: Snapshot): (WaterPoint & { cost?: number })[] {
  if (!dive || !finale) return []
  const stage = finaleStages[finale.foe][finale.stage]
  if (stage === 'valves') return dive.valves.flatMap(({ id, progress, isTurning }) => (progress < 1 ? [{ ...valveSpots[id], cost: isTurning ? IN_USE : 0 }] : []))
  if (stage === 'grips') return dive.grips.flatMap(({ id, isLoose }) => (isLoose ? [] : [{ x: gripSpots[id].x + Math.sin(gripSpots[id].yaw) * GRIP_DISTANCE, y: gripSpots[id].y, z: gripSpots[id].z + Math.cos(gripSpots[id].yaw) * GRIP_DISTANCE }]))
  return stage === 'surface' ? [top] : []
}

export function findPondGuide(from: WaterPoint, snapshot: Snapshot, self: PlayerView): Guide | null {
  const goals: [boolean, GoalKind, readonly WaterPoint[]][] = [
    [self.held, 'grasped', snapshot.dive ? [snapshot.dive.lurker] : []],
    [self.air < BREATHLESS && snapshot.dive !== null, 'air', snapshot.dive ? airSpots(snapshot.dive) : []],
    [true, 'stage', listPlaces(snapshot)],
  ]
  for (const [applies, kind, places] of goals) {
    const way = applies ? findWay(from, places) : null
    if (way) return { kind, ...way }
  }
  return null
}

export function findPondRescue(from: WaterPoint, { players, night }: Pick<Snapshot, 'players' | 'night'>, self: string): Rescue | null {
  const ways = players.flatMap((mate) => {
    const way = mate.id !== self && isInPond(mate) && needsHelp(mate, night) ? findWay(from, [{ x: mate.x, y: mate.height, z: mate.z }]) : null
    return way ? [{ ...way, player: mate.id }] : []
  })
  return closest(ways, ({ distance }) => distance)
}

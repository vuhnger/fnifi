import { EXIT, MACHINES, NEST, descents, isMachineOn, isUnderground, roomAt } from '../../../shared/map/building.ts'
import { lockers } from '../../../shared/map/furniture/furniture.ts'
import { walkableLine } from '../../../shared/map/grid.ts'
import { findPath, mouthsAround } from '../../../shared/map/nav.ts'
import { hasRoom, BEERS, BREAKER, type Item, PLAYER_RADIUS, isBottle, getSackSpace } from '../../../shared/game/rules.ts'
import { type AssignmentView, type GradesView, type ObjectiveView, type PlayerView, type PubView, type SiteView, type Snapshot, canBeHelped, finaleStages } from '../../../shared/game/state.ts'
import { OFFICE_DOORSTEP } from '../../../shared/objects/studentOffice.ts'
import { type PlanetName, SPACE_GATE, isInSpace, planets } from '../../../shared/map/universe.ts'
import { POND_EDGE } from '../../../shared/map/pond.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import { isCarriedLoad } from '../../../shared/objectives/sites.ts'
import { listHunters } from '../fear/threat.ts'
import { scenePlaces } from './figures.ts'
import { bearing, clamp, distance } from '../../../shared/common/math.ts'

export type GoalKind = 'trapped' | 'evade' | 'hide' | 'leave' | 'key' | 'unlock' | 'meet' | 'last' | 'power' | 'deposit' | 'objective' | 'stage' | 'collect' | 'office' | 'planet' | 'home' | 'air' | 'grasped'
export type Goal = { kind: GoalKind; places: readonly Body[] }
type Progress = { distance: number; ahead: Body; path: readonly Body[] }
type Spot = { place: Body; next: number; gap: number }
type Route = Progress & { place: Body }
export type Way = Route & { room: string; climb?: number }
export type Guide = Way & { planet?: PlanetName; kind: GoalKind }
export type Rescue = Way & { player: string }

const FLOOR_PENALTY = 25
const FARTHEST_AHEAD = 5
const NEAREST_AHEAD = { sameFloor: 1, otherFloor: 1.5 }
const AHEAD_STEP = 0.25
const CANDIDATES = 3
const SAME_PLACE = 1
const OFF_PATH = 1.5
const MIN_GAIN = 8

const isUsable = ({ state, assigned, holder }: SiteView, named: string | null, self: string) =>
  state !== 'done' && (state !== 'engaged' || assigned === self) && (named ?? assigned ?? self) === self && (holder ?? self) === self

function listHandInSites({ stage, isFull }: AssignmentView, sites: readonly SiteView[]) {
  if (stage === 'search') return sites.filter(({ kind, state }) => (isFull ? kind === 'tray' : kind === 'page' && state !== 'done'))
  return stage === 'gather' ? sites.filter(({ kind }) => kind === 'tray') : []
}

const placesToSign = ({ isOpen, missing, called }: GradesView, sites: readonly SiteView[]) => (called || (isOpen && missing.length > 0) ? [] : sites)

function listUsableSites({ roll, lecture, pub, assignment, grades, sites, named }: ObjectiveView, self: PlayerView): readonly SiteView[] {
  if (grades) return placesToSign(grades, sites)
  if (assignment) return listHandInSites(assignment, sites)
  if ((lecture && self.seat !== null) || (pub && hasDrunkUp(pub, self.id))) return []
  if (roll) return roll.isOpen && !roll.missing.includes(self.id) ? [] : sites
  const carried = self.laden ? undefined : sites.find(isCarriedLoad)
  if (carried) return [carried]
  return sites.filter((site) => isUsable(site, named, self.id) && (site.kind !== 'desk' || self.laden))
}

export const needsHelp = (mate: Pick<PlayerView, 'status' | 'held'>, night: number) => canBeHelped(mate, night) || mate.held

const hasDrunkUp = ({ stage, beers }: PubView, self: string) => stage === 'drink' && beers[self] === BEERS.each

const isFacedOff = (stage: ReturnType<typeof getStage>) => stage === 'light' || stage === 'disarm' || stage === 'escape'

const getStage = ({ finale }: Snapshot) => (finale ? finaleStages[finale.foe][finale.stage] : null)

const hasKey = ({ bag }: PlayerView) => bag.includes('key')

const hasSack = ({ bag }: PlayerView) => bag.includes('sack')

const listMachines = (self: PlayerView, night: number) => (hasSack(self) ? MACHINES.filter((machine) => isMachineOn(night, machine)) : self.deliveries.map((machine) => MACHINES[machine]))

const isLoaded = (self: PlayerView, returns: number, missing: number) => hasSack(self) || !hasRoom(self.bag, 'bottle') || (missing > 0 && returns >= missing)

const keyGoals = (self: PlayerView, players: readonly PlayerView[], items: readonly Item[]): [boolean, GoalKind, readonly Body[]][] => [
  [hasKey(self), 'unlock', [EXIT]],
  [true, 'key', items.filter(({ kind }) => kind === 'key')],
  [players.some(hasKey), 'meet', [EXIT]],
]

const examPlaces = ({ assignment }: ObjectiveView, self: PlayerView): readonly Body[] => {
  if (assignment?.stage === 'hunt') return lockers
  return assignment?.stage === 'board' && assignment.called === self.id ? [assignment] : []
}

export function listGoals(snapshot: Snapshot, self: PlayerView, items: readonly Item[]): Goal[] {
  const { monster, surgeon, drone, players, powered, exitOpen, objective, finale, deposited, quota, possession } = snapshot
  const stage = getStage(snapshot)
  const refuge = drone ? 'evade' : 'hide'
  const bottles = self.bag.filter(isBottle).length
  const isBaiting = stage === 'bait'
  const hunters = isFacedOff(stage) ? [] : listHunters(snapshot, self.id).filter((foe) => !isBaiting || bottles === 0 || foe === surgeon)
  const isFleeing = hunters.length > 0
  const isWithinReach = (locker: Body) => hunters.every((foe) => separation(self, locker) < separation(foe, locker))
  const isIdle = objective === null && finale === null
  const returns = bottles + getSackSpace(self.bag)
  const machines = listMachines(self, snapshot.night)
  const missing = quota - deposited
  const [sites, examined] = objective ? [listUsableSites(objective, self), examPlaces(objective, self)] : [[], []]
  const goals: [boolean, GoalKind, readonly Body[]][] = [
    [self.held && self.clung === 0, 'trapped', [self]],
    [isFleeing, refuge, lockers.filter(isWithinReach)],
    [isFleeing, refuge, lockers],
    [possession !== null, 'objective', lockers],
    [true, 'objective', examined],
    [true, 'objective', sites.filter(({ assigned }) => assigned === self.id)],
    [true, 'objective', sites],
    [self.bag.includes('last'), 'last', [NEST]],
    [exitOpen, finale ? 'stage' : 'leave', [EXIT]],
    [finale?.foe === 'pond', 'stage', [POND_EDGE]],
    [!powered && isIdle, 'power', [BREAKER]],
    [stage === 'light' && monster.state !== 'absent', 'stage', [monster]],
    [(stage === 'disarm' || isBaiting) && bottles === 0, 'stage', items.filter(({ kind }) => isBottle(kind))],
    [isBaiting && bottles > 0, 'stage', [monster]],
    [!!finale?.scene, 'stage', scenePlaces(self, finale)],
    [stage === 'choice', 'stage', items.filter(({ kind }) => kind === 'last')],
    ...(objective ? [] : keyGoals(self, players, items)),
    [isIdle && returns > 0 && isLoaded(self, returns, missing), 'deposit', machines],
    [isIdle && self.bag.includes('card'), 'office', [OFFICE_DOORSTEP]],
    [isIdle, 'collect', items.filter(({ kind }) => (missing > 0 ? isBottle(kind) : kind === 'last'))],
    [isIdle && returns > 0, 'deposit', machines],
  ]
  return goals.flatMap(([applies, kind, places]) => (applies && places.length > 0 ? [{ kind, places }] : []))
}

export const turnTowards = (from: Body, yaw: number, to: Body) => yaw - bearing(from, to)

export const separation = (a: Body, b: Body) => distance(a, b) + Math.abs(a.floor - b.floor) * FLOOR_PENALTY

const between = (a: Body, b: Body, share: number): Body => ({ floor: share < 0.5 ? a.floor : b.floor, x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share })

function nearestBetween(a: Body, b: Body, { x, z }: Body) {
  const length = distance(a, b)
  return length === 0 ? a : between(a, b, clamp(((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / length ** 2, 0, 1))
}

const isSamePlace = (a: Body, b: Body) => a.floor === b.floor && distance(a, b) < SAME_PLACE

function nearestOn(path: readonly Body[], from: Body): Spot {
  const mouths = mouthsAround(from)
  const exit = path.findLastIndex((cell) => mouths.some((mouth) => isSamePlace(mouth, cell)))
  const first = Math.max(0, exit)
  let nearest: Spot = { place: path[first], next: first + 1, gap: distance(from, path[first]) }
  if (exit >= 0) return nearest
  for (let next = 1; next < path.length; next++) {
    if (path[next - 1].floor !== from.floor) continue
    const place = nearestBetween(path[next - 1], path[next], from)
    const gap = distance(from, place)
    if (nearest.place.floor !== from.floor || gap < nearest.gap) nearest = { place, next, gap }
  }
  return nearest
}

function walkAlong(path: readonly Body[], { place, next, gap }: Spot, reach: number): Body {
  let left = Math.max(0, reach - gap)
  let here = place
  for (let i = next; i < path.length; i++) {
    const length = distance(here, path[i])
    if (length > left) return between(here, path[i], left / length)
    left -= length
    here = path[i]
  }
  return here
}

export function followPath(from: Body, path: readonly Body[]): Progress {
  const spot = nearestOn(path, from)
  const left = [spot.place, ...path.slice(spot.next)]
  const walked = left.reduce((sum, cell, i) => (i > 0 ? sum + distance(cell, left[i - 1]) : sum), spot.gap)
  let reach = FARTHEST_AHEAD
  let ahead = walkAlong(path, spot, reach)
  const least = ahead.floor === from.floor ? NEAREST_AHEAD.sameFloor : NEAREST_AHEAD.otherFloor
  while (reach > least && !isInSpace(from) && (ahead.floor !== from.floor || !walkableLine(from.floor, from, ahead, true))) {
    reach -= AHEAD_STEP
    ahead = walkAlong(path, spot, reach)
  }
  return { distance: walked, ahead, path: left }
}

export function findSpaceGuide(from: Body, { planets: views }: Snapshot['universe']): Guide {
  const open = planets.filter((_, index) => views[index].question !== null)
  const [nearest] = open.sort((a, b) => distance(from, a) - distance(from, b))
  const goal = nearest ? { floor: from.floor, x: nearest.x, z: nearest.z } : SPACE_GATE
  return { kind: nearest ? 'planet' : 'home', planet: nearest?.name, room: '', place: goal, path: [goal], distance: distance(from, goal), ahead: goal }
}

function findRoute(from: Body, { floor, x, z }: Body, world: World): Route[] {
  const place = { floor, x, z }
  const isDetour = (door: number) => descents.includes(door) && !isUnderground(from) && !isUnderground(place)
  const path = findPath(from, place, { doorPenalty: (door) => (world.doorLocked[door] || isDetour(door) ? Infinity : 0), shutters: world.shutters })
  return path ? [{ place, ...followPath(from, path) }] : []
}

function isUsablePath(from: Body, path: readonly Body[], world: World) {
  const { place, gap } = nearestOn(path, from)
  const isNear = place.floor === from.floor && (gap < 2 * PLAYER_RADIUS || (gap <= OFF_PATH && walkableLine(from.floor, from, place)))
  if (!isNear && !mouthsAround(from).some((mouth) => isSamePlace(mouth, place))) return false
  return !path.some((cell, i) => i > 0 && world.barred(path[i - 1], cell))
}

function keepRoute(from: Body, places: readonly Body[], world: World, { place, path }: Route): Route | undefined {
  const isWanted = places.some((other) => isSamePlace(other, place))
  if (!isWanted) return undefined
  return isUsablePath(from, path, world) ? { place, ...followPath(from, path) } : findRoute(from, place, world)[0]
}

function findWay(from: Body, places: readonly Body[], world: World, previous: Way | null): Way | null {
  const kept = previous ? keepRoute(from, places, world, previous) : undefined
  const limit = kept ? kept.distance - MIN_GAIN : Infinity
  const nearest = places.filter((place) => separation(from, place) < limit).sort((a, b) => separation(from, a) - separation(from, b))
  const routes = nearest.slice(0, CANDIDATES).flatMap((place) => findRoute(from, place, world)).filter(({ distance }) => distance < limit)
  const route = routes.sort((a, b) => a.distance - b.distance)[0] ?? kept
  return route ? { room: roomAt(route.place.floor, route.place.x, route.place.z)?.name ?? '', ...route } : null
}

export function findGuide(from: Body, goals: readonly Goal[], world: World, previous: Guide | null = null): Guide | null {
  for (const { kind, places } of goals) {
    const way = findWay(from, places, world, previous)
    if (way) return { kind, ...way }
  }
  return null
}

export function findRescue(from: Body, { players, night }: Pick<Snapshot, 'players' | 'night'>, self: string, world: World, previous: Rescue | null = null): Rescue | null {
  const mates = players.filter((mate) => mate.id !== self && needsHelp(mate, night))
  const way = findWay(from, mates, world, previous)
  if (!way) return null
  const [{ id }] = mates.sort((a, b) => separation(way.place, a) - separation(way.place, b))
  return { ...way, player: id }
}

import { EXIT, MACHINES, MICROWAVE, NEST, roomAt } from '../../../shared/map/building.ts'
import { lockers } from '../../../shared/map/furniture/furniture.ts'
import { entryTo, findPath, walkableLine } from '../../../shared/map/nav.ts'
import { hasRoom, BREAKER, type Item, isBottle } from '../../../shared/game/rules.ts'
import { type ObjectiveView, type PlayerView, type SiteView, type Snapshot, finaleStages } from '../../../shared/game/state.ts'
import { OFFICE_DOORSTEP } from '../../../shared/objects/studentOffice.ts'
import { type PlanetName, SPACE_GATE, planets } from '../../../shared/map/universe.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import { isCarriedLoad } from '../../../shared/objectives/sites.ts'
import { isHunted } from '../fear/threat.ts'
import { distance } from '../../../shared/common/math.ts'

export type GoalKind = 'trapped' | 'socks' | 'hide' | 'hush' | 'revive' | 'free' | 'leave' | 'last' | 'power' | 'deposit' | 'objective' | 'stage' | 'collect' | 'office' | 'planet' | 'home'
export type Goal = { kind: GoalKind; places: readonly Body[] }
type Progress = { distance: number; ahead: Body }
type Route = Progress & { place: Body; path: readonly Body[] }
export type Guide = Route & { planet?: PlanetName; kind: GoalKind; room: string }

const FLOOR_PENALTY = 25
const LOOKAHEAD = 5
const REACHED = 0.5
const STAIR_REACH = 1
const CANDIDATES = 3
const SAME_PLACE = 1
const OFF_PATH = 1.5
const MIN_GAIN = 8
const EARSHOT = 7

const isUsable = ({ state, assigned, holder }: SiteView, named: string | null, self: string) =>
  state !== 'done' && state !== 'engaged' && (named ?? assigned ?? self) === self && (holder ?? self) === self

const isOverheard = ({ invigilator }: Snapshot, self: Body) =>
  invigilator !== null && invigilator.state !== 'leave' && invigilator.floor === self.floor && distance(invigilator, self) < EARSHOT

function sitesFor({ sites, named }: ObjectiveView, self: PlayerView): readonly SiteView[] {
  const carried = self.laden ? undefined : sites.find(isCarriedLoad)
  if (carried) return [carried]
  return sites.filter((site) => isUsable(site, named, self.id) && (site.kind !== 'desk' || self.laden))
}

const isFacedOff = (stage: ReturnType<typeof stageOf>) => stage === 'light' || stage === 'disarm' || stage === 'escape'

const stageOf = ({ finale }: Snapshot) => (finale ? finaleStages[finale.foe][finale.stage] : null)

export function goalsFor(snapshot: Snapshot, self: PlayerView, items: readonly Item[]): Goal[] {
  const { monster, surgeon, microwave, players, powered, exitOpen, objective, finale, deposited, quota } = snapshot
  const stage = stageOf(snapshot)
  const isFleeing = isHunted(snapshot, self.id) && !isFacedOff(stage)
  const isWithinReach = (locker: Body) => separation(self, locker) < separation(surgeon ?? monster, locker)
  const isIdle = objective === null && finale === null
  const bottles = self.bag.filter(isBottle).length
  const missing = quota - deposited
  const downed = players.filter(({ id, status }) => id !== self.id && status === 'downed')
  const captives = players.filter(({ id, held }) => id !== self.id && held)
  const sites = objective ? sitesFor(objective, self) : []
  const goals: [boolean, GoalKind, readonly Body[]][] = [
    [self.held, 'trapped', [self]],
    [microwave.wanted && self.bag.includes('socks'), 'socks', [MICROWAVE]],
    [isFleeing, 'hide', lockers.filter(isWithinReach)],
    [isFleeing, 'hide', lockers],
    [isOverheard(snapshot, self), 'hush', [self]],
    [downed.length > 0, 'revive', downed],
    [captives.length > 0, 'free', captives],
    [self.bag.includes('last'), 'last', [NEST]],
    [exitOpen, finale ? 'stage' : 'leave', [EXIT]],
    [!powered && finale === null, 'power', [BREAKER]],
    [true, 'objective', sites.filter(({ assigned }) => assigned === self.id)],
    [true, 'objective', sites],
    [stage === 'light', 'stage', [monster]],
    [stage === 'disarm' && bottles === 0, 'stage', items.filter(({ kind }) => isBottle(kind))],
    [stage === 'choice', 'stage', items.filter(({ kind }) => kind === 'last')],
    [isIdle && bottles > 0 && (!hasRoom(self.bag, 'bottle') || (missing > 0 && bottles >= missing)), 'deposit', MACHINES],
    [isIdle && self.bag.includes('card'), 'office', [OFFICE_DOORSTEP]],
    [isIdle, 'collect', items.filter(({ kind }) => (missing > 0 ? isBottle(kind) : kind === 'last'))],
    [isIdle && bottles > 0, 'deposit', MACHINES],
  ]
  return goals.flatMap(([applies, kind, places]) => (applies && places.length > 0 ? [{ kind, places }] : []))
}

export const turnTowards = (from: Body, yaw: number, { x, z }: Body) => yaw - Math.atan2(x - from.x, z - from.z)

const separation = (a: Body, b: Body) => distance(a, b) + Math.abs(a.floor - b.floor) * FLOOR_PENALTY

function nearestOn(path: readonly Body[], from: Body) {
  let nearest = -1
  for (let i = 0; i < path.length; i++) {
    if (path[i].floor === from.floor && (nearest < 0 || distance(path[i], from) < distance(path[nearest], from))) nearest = i
  }
  return nearest
}

const middleOf = (cells: readonly Body[]): Body => ({
  floor: cells[0].floor,
  x: cells.reduce((sum, { x }) => sum + x, 0) / cells.length,
  z: cells.reduce((sum, { z }) => sum + z, 0) / cells.length,
})

export function followPath(from: Body, path: readonly Body[]): Progress {
  const entry = entryTo(from)
  const start = Math.max(0, nearestOn(path, entry))
  const climb = path.findIndex((cell, i) => i > start && cell.floor !== path[i - 1].floor)
  const isAtStair = climb > 0 && distance(entry, path[climb - 1]) < STAIR_REACH
  const next = isAtStair ? climb : entry === from ? path.findIndex((cell, i) => i >= start && distance(from, cell) > REACHED) : start
  const upcoming = [path.at(next)!]
  let walked = distance(from, path[start])
  for (let i = start + 1; i < path.length; i++) {
    walked += distance(path[i], path[i - 1])
    if (i > next && walked < LOOKAHEAD && path[i].floor === upcoming[0].floor) upcoming.push(path[i])
  }
  const fewest = Math.max(1, upcoming.length / 2)
  while (upcoming.length > fewest && !walkableLine(from.floor, from, middleOf(upcoming), true)) upcoming.pop()
  return { distance: walked, ahead: middleOf(upcoming) }
}

export function findSpaceGuide(from: Body, { planets: views }: Snapshot['universe']): Guide {
  const open = planets.filter((_, index) => views[index].question !== null)
  const [nearest] = open.sort((a, b) => distance(from, a) - distance(from, b))
  const goal = nearest ? { floor: from.floor, x: nearest.x, z: nearest.z } : SPACE_GATE
  return { kind: nearest ? 'planet' : 'home', planet: nearest?.name, room: '', place: goal, path: [goal], distance: distance(from, goal), ahead: goal }
}

function findRoute(from: Body, { floor, x, z }: Body, world: World): Route[] {
  const place = { floor, x, z }
  const path = findPath(from, place, { doorPenalty: (door) => (world.doorLocked[door] ? Infinity : 0), shutters: world.shutters })
  return path ? [{ place, path, ...followPath(from, path) }] : []
}

function isUsablePath(from: Body, path: readonly Body[], world: World) {
  const entry = entryTo(from)
  const nearest = path[nearestOn(path, entry)]
  if (!nearest || distance(nearest, entry) > OFF_PATH || !walkableLine(entry.floor, entry, nearest)) return false
  return !path.some((cell, i) => i > 0 && world.barred(path[i - 1], cell))
}

function keepRoute(from: Body, places: readonly Body[], world: World, { place, path }: Route): Route | undefined {
  const isWanted = places.some((other) => other.floor === place.floor && distance(other, place) < SAME_PLACE)
  if (!isWanted) return undefined
  return isUsablePath(from, path, world) ? { place, path, ...followPath(from, path) } : findRoute(from, place, world)[0]
}

export function findGuide(from: Body, goals: readonly Goal[], world: World, previous: Guide | null = null): Guide | null {
  for (const { kind, places } of goals) {
    const kept = previous ? keepRoute(from, places, world, previous) : undefined
    const limit = kept ? kept.distance - MIN_GAIN : Infinity
    const nearest = places.filter((place) => separation(from, place) < limit).sort((a, b) => separation(from, a) - separation(from, b))
    const routes = nearest.slice(0, CANDIDATES).flatMap((place) => findRoute(from, place, world)).filter(({ distance }) => distance < limit)
    const route = routes.sort((a, b) => a.distance - b.distance)[0] ?? kept
    if (route) return { kind, room: roomAt(route.place.floor, route.place.x, route.place.z)?.name ?? '', ...route }
  }
  return null
}

import { EXIT, MACHINE, MICROWAVE, NEST, roomAt, stairAt, stairMouth } from '../../shared/building.ts'
import { lockers } from '../../shared/furniture.ts'
import { findPath, walkableLine } from '../../shared/nav.ts'
import { BAG_SIZE, BREAKER, type Item, NIGHT_SECONDS, isBottle } from '../../shared/rules.ts'
import { type PlayerView, type SiteView, type Snapshot, finaleStages } from '../../shared/state.ts'
import { type PlanetName, SPACE_GATE, planets } from '../../shared/universe.ts'
import type { Body, World } from '../../shared/world.ts'
import { isHunted } from './threat.ts'

export type GoalKind = 'trapped' | 'socks' | 'hide' | 'revive' | 'free' | 'leave' | 'last' | 'power' | 'deposit' | 'objective' | 'stage' | 'collect' | 'planet' | 'home'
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
const RETURN_SECONDS = 90

const isUsable = ({ state, assigned, holder }: SiteView, named: string | null, self: string) =>
  state !== 'done' && state !== 'engaged' && (named ?? assigned ?? self) === self && (holder ?? self) === self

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
  const goals: [boolean, GoalKind, readonly Body[]][] = [
    [self.held, 'trapped', [self]],
    [microwave.wanted && self.bag.includes('socks'), 'socks', [MICROWAVE]],
    [isFleeing, 'hide', lockers.filter(isWithinReach)],
    [isFleeing, 'hide', lockers],
    [downed.length > 0, 'revive', downed],
    [captives.length > 0, 'free', captives],
    [self.bag.includes('last'), 'last', [NEST]],
    [exitOpen, finale ? 'stage' : 'leave', [EXIT]],
    [!powered && finale === null, 'power', [BREAKER]],
    [objective !== null, 'objective', objective?.sites.filter((site) => isUsable(site, objective.named, self.id)) ?? []],
    [stage === 'light', 'stage', [monster]],
    [stage === 'disarm' && bottles === 0, 'stage', items.filter(({ kind }) => isBottle(kind))],
    [stage === 'choice', 'stage', items.filter(({ kind }) => kind === 'last')],
    [isIdle && bottles > 0 && (self.bag.length >= BAG_SIZE || (missing > 0 && bottles >= missing)), 'deposit', [MACHINE]],
    [isIdle, 'collect', items.filter(({ kind }) => (missing > 0 ? isBottle(kind) : kind === 'last'))],
    [isIdle && bottles > 0, 'deposit', [MACHINE]],
  ]
  return goals.flatMap(([applies, kind, places]) => (applies && places.length > 0 ? [{ kind, places }] : []))
}

export const turnTowards = (from: Body, yaw: number, { x, z }: Body) => yaw - Math.atan2(x - from.x, z - from.z)

const flatGap = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.z - b.z)
const separation = (a: Body, b: Body) => flatGap(a, b) + Math.abs(a.floor - b.floor) * FLOOR_PENALTY

function entryTo(from: Body): Body {
  const stair = stairAt(from.floor, from.x, from.z)
  return stair && !stair.isSpiral ? { floor: from.floor, ...stairMouth(stair, from.floor) } : from
}

function nearestOn(path: readonly Body[], from: Body) {
  let nearest = -1
  for (let i = 0; i < path.length; i++) {
    if (path[i].floor === from.floor && (nearest < 0 || flatGap(path[i], from) < flatGap(path[nearest], from))) nearest = i
  }
  return nearest
}

export function followPath(from: Body, path: readonly Body[]): Progress {
  const entry = entryTo(from)
  const start = Math.max(0, nearestOn(path, entry))
  const climb = path.findIndex((cell, i) => i > start && cell.floor !== path[i - 1].floor)
  const isAtStair = climb > 0 && flatGap(entry, path[climb - 1]) < STAIR_REACH
  const next = isAtStair ? climb : entry === from ? path.findIndex((cell, i) => i >= start && flatGap(from, cell) > REACHED) : start
  let ahead = path.at(next)!
  let distance = flatGap(from, path[start])
  let isStraight = true
  for (let i = start + 1; i < path.length; i++) {
    distance += flatGap(path[i], path[i - 1])
    if (i <= next) continue
    isStraight &&= distance < LOOKAHEAD && path[i].floor === from.floor && walkableLine(from.floor, from, path[i])
    if (isStraight) ahead = path[i]
  }
  return { distance, ahead }
}

export function findSpaceGuide(from: Body, { planets: views }: Snapshot['universe'], elapsed: number): Guide {
  const open = planets.filter((_, index) => views[index].question !== null)
  const [nearest] = open.sort((a, b) => flatGap(from, { floor: from.floor, ...a }) - flatGap(from, { floor: from.floor, ...b }))
  const isLeaving = !nearest || elapsed > NIGHT_SECONDS - RETURN_SECONDS
  const goal = isLeaving ? SPACE_GATE : { floor: from.floor, x: nearest.x, z: nearest.z }
  return { kind: isLeaving ? 'home' : 'planet', planet: isLeaving ? undefined : nearest.name, room: '', place: goal, path: [goal], distance: flatGap(from, goal), ahead: goal }
}

function findRoute(from: Body, { floor, x, z }: Body, world: World): Route[] {
  const place = { floor, x, z }
  const path = findPath(entryTo(from), place, { doorPenalty: (door) => (world.doorLocked[door] ? Infinity : 0), shutters: world.shutters })
  return path ? [{ place, path, ...followPath(from, path) }] : []
}

function isUsablePath(from: Body, path: readonly Body[], world: World) {
  const entry = entryTo(from)
  const nearest = path[nearestOn(path, entry)]
  if (!nearest || flatGap(nearest, entry) > OFF_PATH || !walkableLine(entry.floor, entry, nearest)) return false
  return !path.some((cell, i) => i > 0 && world.barred(path[i - 1], cell))
}

function keepRoute(from: Body, places: readonly Body[], world: World, { place, path }: Route): Route | undefined {
  const isWanted = places.some((other) => other.floor === place.floor && flatGap(other, place) < SAME_PLACE)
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

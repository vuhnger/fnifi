import { heightAt } from '../../../shared/map/building.ts'
import { approach, distance } from '../../../shared/common/math.ts'
import { EYE_STANDING, MAW } from '../../../shared/game/rules.ts'
import type { DepthsView } from '../../../shared/oddities/depths.ts'
import { type DiveView, type DroneState, type DroneView, type LecturerState, type LecturerView, type MonsterView, type PlayerView, type Snapshot, type SurgeonState, type SurgeonView, isPossessed } from '../../../shared/game/state.ts'
import { isInPond, span } from '../../../shared/map/pond.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import type { FigureMode } from '../../../shared/monster/pack.ts'
import { listFigures, findHolder, findNearest } from '../player/figures.ts'

type Vector = { x: number; y: number; z: number }
type Foes = Pick<Snapshot, 'monster' | 'surgeon' | 'drone' | 'lecturer'>
export type Threat = { place: Body; distance: number; isPresent: boolean; isVisible: boolean; isSeen: boolean; isChasing: boolean; occlusion: number }

export const ABSENT_DISTANCE = 99
const FLOOR_DISTANCE = 14
const PURSUIT_DISTANCE = 16
const CLOSING_DISTANCE = 7
const CHEST_HEIGHT = 1.4
const VIEW_CONE = 0.6
const RISE_RATE = 2.5
const CALM_RATE = 0.35
const PURSUITS = new Set<SurgeonState | DroneState | LecturerState>(['hunt', 'charge', 'attack', 'aim', 'dive', 'rage'])
const CLOSING = new Set<FigureMode>(['chase', 'cling', 'haul'])

const isPursuing = (foe: MonsterView | SurgeonView | DroneView | LecturerView, self: string) => foe.target === self && ('form' in foe ? foe.state === 'chase' : PURSUITS.has(foe.state))

export const listHunters = ({ monster, surgeon, drone, lecturer }: Foes, self: string): Body[] => [monster, surgeon, drone, lecturer].flatMap((foe) => (foe && isPursuing(foe, self) ? [foe] : []))

function isAhead(target: Vector, eye: Vector, facing: Vector) {
  const [x, y, z] = [target.x - eye.x, target.y - eye.y, target.z - eye.z]
  return x * facing.x + y * facing.y + z * facing.z > VIEW_CONE * Math.hypot(x, y, z)
}

export function getOcclusion(place: Body, floor: number, isVisible: boolean) {
  if (place.floor !== floor) return 0.85
  return isVisible ? 0 : 0.65
}

export function senseThreat({ monster, surgeon, drone }: Omit<Foes, 'lecturer'>, self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World): Threat {
  const foe = drone ?? (monster.state === 'absent' && surgeon ? surgeon : monster)
  return sensePlace(foe, isPursuing(foe, self), floor, eye, facing, world)
}

export const senseSurgeon = ({ surgeon, finale }: Pick<Snapshot, 'surgeon' | 'finale'>, self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World) =>
  surgeon && finale?.foe === 'both' ? sensePlace(surgeon, isPursuing(surgeon, self), floor, eye, facing, world) : null

export const senseLecturer = ({ lecturer }: Pick<Snapshot, 'lecturer'>, self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World) =>
  lecturer && sensePlace(lecturer, isPursuing(lecturer, self), floor, eye, facing, world)

export const senseDrone = ({ drone }: Pick<Snapshot, 'drone'>, self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World) =>
  drone && sensePlace(drone, isPursuing(drone, self), floor, eye, facing, world)

export const senseFollower = ({ follower }: Pick<Snapshot, 'follower'>, floor: Body['floor'], eye: Vector, facing: Vector, world: World) =>
  follower && sensePlace(follower, false, floor, eye, facing, world)

export function sensePossessed({ possession, players }: Pick<Snapshot, 'possession' | 'players'>, self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World) {
  if (!possession || possession.state === 'waking' || isPossessed(players, self)) return null
  const threat = sensePlace(possession, false, floor, eye, facing, world)
  return { ...threat, isChasing: possession.state === 'hunt' && threat.isVisible && threat.distance < PURSUIT_DISTANCE }
}

export function senseCrowd(finale: Snapshot['finale'], floor: Body['floor'], eye: Vector, facing: Vector, world: World) {
  const figures = listFigures(finale)
  const hunting = figures.filter(({ mode }) => CLOSING.has(mode))
  const nearest = findNearest({ floor, x: eye.x, z: eye.z }, hunting.length > 0 ? hunting : figures)
  if (!nearest) return null
  const threat = sensePlace({ ...nearest, state: nearest.mode }, false, floor, eye, facing, world)
  return { ...threat, isChasing: hunting.length > 0 && threat.distance < CLOSING_DISTANCE }
}

export function senseToddler(finale: Snapshot['finale'], self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World) {
  const toddler = findHolder({ finale })
  return toddler && sensePlace({ ...toddler, state: toddler.mood }, toddler.target === self, floor, eye, facing, world)
}

function sensePlace(place: Body & { state: string }, isChasing: boolean, floor: Body['floor'], eye: Vector, facing: Vector, world: World): Threat {
  const isPresent = place.state !== 'absent'
  if (!isPresent) return { place, distance: ABSENT_DISTANCE, isPresent, isVisible: false, isSeen: false, isChasing: false, occlusion: 0 }
  const isVisible = place.floor === floor && world.clear(floor, eye, place, EYE_STANDING)
  const chest = { x: place.x, y: heightAt(place.floor, place.x, place.z) + CHEST_HEIGHT, z: place.z }
  return {
    place,
    distance: distance(place, eye) + (place.floor === floor ? 0 : FLOOR_DISTANCE),
    isPresent,
    isVisible,
    isSeen: isVisible && isAhead(chest, eye, facing),
    isChasing,
    occlusion: getOcclusion(place, floor, isVisible),
  }
}

function tensionGoal({ distance, isSeen, isChasing }: Threat) {
  if (isChasing) return 1
  if (isSeen) return Math.max(0.5, 1 - distance / 30)
  return Math.max(0, 0.75 - distance / 24)
}

export const pickWorst = (threat: Threat, other: Threat | null) => (other && tensionGoal(other) > tensionGoal(threat) ? other : threat)

const CHARGES = new Set<string>(['chase', 'feint'])
const DEEP_UNEASE = 0.2
const NEAR_IN_WATER = 0.85
const FAR_IN_WATER = 16
const UNEASE = { least: 0.25, most: 0.6 }

export function unease(depths: DepthsView | null) {
  if (!depths) return 0
  return depths.figures.some(({ mood }) => CHARGES.has(mood)) ? 1 : UNEASE.least + (UNEASE.most - UNEASE.least) * depths.dread
}

export function uneaseInWater(dive: DiveView | null, watched: PlayerView) {
  if (!dive || !isInPond(watched)) return 0
  const { lurker, maw } = dive
  if (lurker.state === 'lunge' || lurker.state === 'hold') return 1
  const closeness = lurker.state === 'lurk' ? 0 : NEAR_IN_WATER - span(lurker, { x: watched.x, y: watched.height, z: watched.z }) / FAR_IN_WATER
  return Math.max(DEEP_UNEASE, closeness, maw === null || maw <= MAW.lowest ? 0 : NEAR_IN_WATER)
}

export function easeTension(tension: number, threat: Threat, dt: number) {
  const goal = tensionGoal(threat)
  return tension + (goal - tension) * approach(dt, goal > tension ? RISE_RATE : CALM_RATE)
}

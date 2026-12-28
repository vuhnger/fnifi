import { CEILING_HEIGHT, doors } from '../../../shared/map/building.ts'
import { distance } from '../../../shared/common/math.ts'
import { clingable } from '../../../shared/monster/climbing.ts'
import { isWalkable } from '../../../shared/map/grid.ts'
import { EYE_STANDING } from '../../../shared/game/rules.ts'
import type { Body } from '../../../shared/map/world.ts'
import { type Dazed, isInSight, spotAround, yawThrough } from './dazed.ts'

export type Vision = { act: 'loom' | 'charge'; body: Body; left: number; speed?: number; cling?: number; haste?: number; hold?: number }
type Beat = { find: (dazed: Dazed) => Omit<Vision, 'left'> | null; patience: number; seconds: number; rest: number }

const FACE_TO_FACE = 1.35
const DOORWAY = { near: 0.4, far: 2.8, beyond: 0.9 }
const RUSH = { near: 6, far: 16, haste: 2.6 }
const OVERHEAD = { ahead: 2.8, creep: 1.2 }

const isOpenSpot = ({ body, world }: Dazed, spot: Body) => isWalkable(spot) && world.clear(body.floor, body, spot, EYE_STANDING)

function inDoorway(dazed: Dazed) {
  const { body, world } = dazed
  for (const door of doors) {
    const away = distance(door, body)
    if (door.floor !== body.floor || door.kind === 'lift' || !world.doorOpen[door.id] || away < DOORWAY.near || away > DOORWAY.far) continue
    const spot = spotAround(door, yawThrough(door, body), -DOORWAY.beyond)
    if (isWalkable(spot) && isInSight(dazed, spot)) return { act: 'loom' as const, body: spot }
  }
  return null
}

const faceToFace = (turn: number) => (dazed: Dazed) => {
  const spot = spotAround(dazed.body, dazed.yaw + turn, FACE_TO_FACE)
  return isOpenSpot(dazed, spot) ? { act: 'loom' as const, body: spot, hold: FACE_TO_FACE } : null
}

function downTheHall(dazed: Dazed) {
  for (let away = RUSH.far; away >= RUSH.near; away--) {
    const spot = spotAround(dazed.body, dazed.yaw, away)
    if (isOpenSpot(dazed, spot)) return { act: 'charge' as const, body: spot, haste: RUSH.haste }
  }
  return null
}

function onTheCeiling(dazed: Dazed) {
  const spot = spotAround(dazed.body, dazed.yaw, OVERHEAD.ahead)
  return clingable(spot) && isOpenSpot(dazed, spot) ? { act: 'loom' as const, body: spot, cling: CEILING_HEIGHT, speed: OVERHEAD.creep } : null
}

const inFront = faceToFace(0)
const behind = faceToFace(Math.PI)
const flash = { patience: 0.2, seconds: 0.35, rest: 0.05 }

const script: readonly Beat[] = [
  { find: inDoorway, patience: 5, seconds: 0.9, rest: 0.25 },
  { find: behind, patience: 0.5, seconds: 1.5, rest: 0.2 },
  { find: downTheHall, patience: 2, seconds: 4, rest: 0.15 },
  { find: onTheCeiling, patience: 1, seconds: 1.8, rest: 0.3 },
  { find: inFront, ...flash },
  { find: behind, ...flash },
  { find: inFront, ...flash },
  { find: behind, ...flash },
  { find: inFront, ...flash, seconds: 0.8 },
]

export class Frenzy {
  private beat = script.length
  private waited = 0

  get isRaging() {
    return this.beat < script.length
  }

  start() {
    this.beat = this.waited = 0
  }

  stop() {
    this.beat = script.length
  }

  next(dt: number, dazed: Dazed): Vision | null {
    const { find, patience, seconds, rest } = script[this.beat]
    this.waited += dt
    if (this.waited < 0) return null
    const vision = find(dazed)
    if (!vision && this.waited < patience) return null
    this.beat++
    this.waited = -rest
    return vision && { ...vision, left: seconds }
  }
}

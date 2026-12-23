import { heightAt } from '../../shared/building.ts'
import { approach } from '../../shared/math.ts'
import { EYE_STANDING } from '../../shared/rules.ts'
import type { Snapshot } from '../../shared/state.ts'
import type { Body, World } from '../../shared/world.ts'

type Vector = { x: number; y: number; z: number }
export type Threat = { distance: number; isPresent: boolean; isVisible: boolean; isSeen: boolean; isChasing: boolean; occlusion: number }

const ABSENT_DISTANCE = 99
const FLOOR_DISTANCE = 14
const CHEST_HEIGHT = 1.4
const VIEW_CONE = 0.6
const RISE_RATE = 2.5
const CALM_RATE = 0.35

function isAhead(target: Vector, eye: Vector, facing: Vector) {
  const [x, y, z] = [target.x - eye.x, target.y - eye.y, target.z - eye.z]
  return x * facing.x + y * facing.y + z * facing.z > VIEW_CONE * Math.hypot(x, y, z)
}

export function occlusionOf(place: Body, floor: number, isVisible: boolean) {
  if (place.floor !== floor) return 0.85
  return isVisible ? 0 : 0.65
}

export function senseThreat({ monster }: Pick<Snapshot, 'monster'>, self: string, floor: Body['floor'], eye: Vector, facing: Vector, world: World): Threat {
  const isPresent = monster.state !== 'absent'
  if (!isPresent) return { distance: ABSENT_DISTANCE, isPresent, isVisible: false, isSeen: false, isChasing: false, occlusion: 0 }
  const isVisible = monster.floor === floor && world.clear(floor, eye, monster, EYE_STANDING)
  const chest = { x: monster.x, y: heightAt(monster.floor, monster.x, monster.z) + CHEST_HEIGHT, z: monster.z }
  return {
    distance: Math.hypot(monster.x - eye.x, monster.z - eye.z) + (monster.floor === floor ? 0 : FLOOR_DISTANCE),
    isPresent,
    isVisible,
    isSeen: isVisible && isAhead(chest, eye, facing),
    isChasing: monster.state === 'chase' && monster.target === self,
    occlusion: occlusionOf(monster, floor, isVisible),
  }
}

function tensionGoal({ distance, isSeen, isChasing }: Threat) {
  if (isChasing) return 1
  if (isSeen) return Math.max(0.35, 0.95 - distance / 28)
  return Math.max(0, 0.45 - distance / 40)
}

export function easeTension(tension: number, threat: Threat, dt: number) {
  const goal = tensionGoal(threat)
  return tension + (goal - tension) * approach(dt, goal > tension ? RISE_RATE : CALM_RATE)
}

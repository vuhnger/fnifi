import type * as THREE from 'three'
import { type Floor, heightAt } from '../../../shared/map/building.ts'
import { POND_FLOOR, isClearWater } from '../../../shared/map/pond.ts'
import type { World } from '../../../shared/map/world.ts'
import { getFloorLevel } from '../engine/shapes.ts'

const BEAM_REACH = 16
const GLARE_DISTANCE = 2
const WATER_STEP = 0.7

export function beamLength(world: World, floor: Floor, eye: { x: number; y: number; z: number }, yaw: number, pitch: number) {
  const { x, y, z } = eye
  const lit = world.reach(floor, { x, z }, yaw, BEAM_REACH)
  const ahead = Math.hypot(lit.x - x, lit.z - z) / Math.max(0.2, Math.cos(pitch))
  const edge = (pitch < 0 ? y - heightAt(floor, x, z) : 1.6) / Math.max(0.01, Math.abs(Math.sin(pitch)))
  return Math.min(ahead, edge)
}

export function beamLengthInWater(eye: THREE.Vector3, direction: THREE.Vector3) {
  const from = { x: eye.x, y: eye.y - getFloorLevel(POND_FLOOR), z: eye.z }
  let reach = WATER_STEP
  while (reach < BEAM_REACH && isClearWater(from, { x: from.x + direction.x * reach, y: from.y + direction.y * reach, z: from.z + direction.z * reach })) reach += WATER_STEP
  return reach
}

export function exposureReach(beam: number, figure: number) {
  return Math.min(beam, figure + Math.max(0, figure - GLARE_DISTANCE) / 2)
}

export const flutter = (time: number) => (Math.sin(time * 61) + Math.sin(time * 37) > -0.9 ? 1 : 0.15)

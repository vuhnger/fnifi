import * as THREE from 'three'
import { groundAt } from '../../../shared/map/world.ts'
import type { ClipName } from '../engine/assets.ts'
import type { Character } from './character.ts'
import type { Pose } from '../engine/track.ts'

const LYING_LENGTH = 1.75
const LYING_HEIGHT = 0.14
const RUN_SPEED = 3.4
const STILL_SPEED = 0.12
const LAMP_AIM = 6
export const VISIBLE_DISTANCE = { monster: 60, player: 46 }
export const SEAT_BACK = 0.05
const hips = new THREE.Vector3()

export type Footfall = { monster: boolean; isSurgeon?: boolean; x: number; y: number; z: number; speed: number }

export const place = (object: THREE.Object3D, pose: Pose) => {
  object.position.set(pose.x, pose.y ?? groundAt(pose.floor, pose.x, pose.z), pose.z)
  object.rotation.y = pose.yaw
}

export const isStill = (speed: number) => speed < STILL_SPEED
export const isRunning = (speed: number) => speed > RUN_SPEED
export const stepLengthAt = (speed: number) => (isRunning(speed) ? 1.25 : 0.78)

export function aimAhead({ position, target }: THREE.SpotLight, yaw: number, drop: number) {
  target.position.set(position.x + Math.sin(yaw) * LAMP_AIM, position.y - drop, position.z + Math.cos(yaw) * LAMP_AIM)
}

export const getGait = (speed: number, crouched: boolean): ClipName => (speed < 0.2 ? (crouched ? 'crouch' : 'idle') : isRunning(speed) ? 'run' : 'walk')

export const lay = (body: THREE.Object3D, lying: boolean, height = 0) => {
  body.rotation.x = lying ? -Math.PI / 2 : 0
  body.position.y = lying ? LYING_HEIGHT : height
  body.position.z = lying ? LYING_LENGTH / 2 : 0
}

export function seat(character: Character) {
  character.play('sit', 0)
  character.root.position.set(0, 0, 0)
  character.root.updateWorldMatrix(true, true)
  hips.setFromMatrixPosition(character.bone('Pelvis').matrixWorld)
  character.root.parent!.worldToLocal(hips)
  character.root.position.set(-hips.x, 0, -hips.z - SEAT_BACK)
}

export class Stride {
  private travelled = 0

  step(distance: number, length: number) {
    this.travelled += distance
    if (this.travelled < length) return false
    this.travelled %= length
    return true
  }
}

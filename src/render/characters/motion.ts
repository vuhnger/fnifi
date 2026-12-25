import type * as THREE from 'three'
import { groundAt } from '../../../shared/map/world.ts'
import type { ClipName } from '../engine/assets.ts'
import type { Pose } from '../engine/track.ts'

const LYING_LENGTH = 1.75
const LYING_HEIGHT = 0.14
const RUN_SPEED = 3.4

export type Footfall = { monster: boolean; isSurgeon?: boolean; x: number; y: number; z: number; speed: number }

export const place = (object: THREE.Object3D, pose: Pose) => {
  object.position.set(pose.x, groundAt(pose.floor, pose.x, pose.z), pose.z)
  object.rotation.y = pose.yaw
}

export const isRunning = (speed: number) => speed > RUN_SPEED

export const gaitOf = (speed: number, crouched: boolean): ClipName => (speed < 0.2 ? (crouched ? 'crouch' : 'idle') : isRunning(speed) ? 'run' : 'walk')

export const lay = (body: THREE.Object3D, lying: boolean, height = 0) => {
  body.rotation.x = lying ? -Math.PI / 2 : 0
  body.position.y = lying ? LYING_HEIGHT : height
  body.position.z = lying ? LYING_LENGTH / 2 : 0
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

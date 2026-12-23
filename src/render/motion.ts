import type * as THREE from 'three'
import { heightAt } from '../../shared/building.ts'
import type { Pose } from './track.ts'

export type Footfall = { monster: boolean; x: number; y: number; z: number; speed: number }

export const place = (object: THREE.Object3D, pose: Pose) => {
  object.position.set(pose.x, heightAt(pose.floor, pose.x, pose.z), pose.z)
  object.rotation.y = pose.yaw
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

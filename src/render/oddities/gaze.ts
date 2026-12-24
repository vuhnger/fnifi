import * as THREE from 'three'
import { approach, clamp } from '../../../shared/common/math.ts'
import { tilt } from '../characters/tilt.ts'
import { UP } from '../engine/geometry.ts'

const FARTHEST_TURN = 2.7
const TURN_RATE = 2.4
const shares = { Bip01_Neck: 0.3, Bip01_L_Clavicle: -0.3, Bip01_R_Clavicle: -0.3, Bip01_Head: 0.7 }

export class Gaze {
  private readonly root: THREE.Object3D
  private readonly joints: { bone: THREE.Object3D; share: number; rest: THREE.Quaternion }[]
  private turned = 0

  constructor(root: THREE.Object3D) {
    this.root = root
    this.joints = Object.entries(shares).map(([name, share]) => {
      const bone = root.getObjectByName(name)!
      return { bone, share, rest: bone.quaternion.clone() }
    })
  }

  release() {
    for (const { bone, rest } of this.joints) bone.quaternion.copy(rest)
  }

  turn(dt: number, angle: number) {
    this.turned += (clamp(angle, -FARTHEST_TURN, FARTHEST_TURN) - this.turned) * approach(dt, TURN_RATE)
    for (const { bone, rest } of this.joints) rest.copy(bone.quaternion)
    for (const { bone, share } of this.joints) tilt(this.root, bone, this.turned * share, UP)
  }
}

import * as THREE from 'three'
import { type Cast, Character } from '../../characters/character.ts'
import type { DeathStage, Spot } from './deathStage.ts'
import { bendLimb } from '../../characters/limb.ts'
import { bindMatrix, type Chunks, patchMaterial, type Uniforms } from '../../characters/skin.ts'

type Limbs = { hand: Spot; foot: Spot }

export const FEET = 1.52
export const BACK = 0.13
const BELLY = 0.13
const PROPPED = 0.3
const SIDES = [['L', -1], ['R', 1]] as const

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const origin = new THREE.Vector3()

export class Patient {
  readonly root: THREE.Group
  private readonly body: Character

  constructor(cast: Cast, uniforms: Uniforms, wounds: Chunks) {
    this.body = new Character(cast, 'student4')
    this.root = this.body.root
    this.root.updateMatrixWorld(true)
    this.root.traverse((mesh) => {
      if (mesh instanceof THREE.SkinnedMesh) patchMaterial(mesh.material as THREE.Material, { toBind: { value: bindMatrix(mesh) }, ...uniforms }, wounds)
    })
    this.body.play('idle', 0)
    this.body.update(0.01)
    this.body.tilt(this.body.bone('Spine1'), PROPPED)
    this.body.bone('Head').scale.setScalar(0.001)
  }

  pointOn(out: THREE.Vector3, x: number, y: number) {
    return this.root.localToWorld(out.set(x, y, BELLY))
  }

  pointAlong(out: THREE.Vector3, from: string, to: string, share: number) {
    return this.body.bone(from).getWorldPosition(out).lerp(this.body.bone(to).getWorldPosition(target), share)
  }

  lie(stage: DeathStage, at: Spot, limbsOf: (outward: -1 | 1) => Limbs) {
    const { root, body } = this
    stage.place(root.position, at)
    root.rotation.set(-Math.PI / 2, stage.yaw, 0, 'YXZ')
    root.updateMatrixWorld(true)
    for (const [side, outward] of SIDES) {
      const { hand, foot } = limbsOf(outward)
      this.bend(stage, [`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`], hand, [0, outward, -0.4])
      this.bend(stage, [`${side}_Thigh`, `${side}_Calf`, `${side}_Foot`], foot, [0, outward * 0.4, 1])
    }
    body.root.updateMatrixWorld(true)
  }

  private bend(stage: DeathStage, [upper, lower, end]: [string, string, string], at: Spot, elbow: Spot) {
    stage.place(origin, [0, 0, 0])
    stage.place(pole, elbow).sub(origin)
    bendLimb(this.body.bone(upper), this.body.bone(lower), this.body.bone(end), stage.place(target, at), pole)
  }
}

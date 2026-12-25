import * as THREE from 'three'
import { type Cast, Character } from '../../characters/character.ts'
import type { DeathStage, Spot } from './deathStage.ts'
import { bindMatrix, type Chunks, patchMaterial, type Uniforms } from '../../characters/skin.ts'

type Limbs = { hand: Spot; foot: Spot }

export const FEET = 1.52
export const BACK = 0.13
const BELLY = 0.13
const PROPPED = 0.3
const SIDES = [['L', -1], ['R', 1]] as const

export const RAGGED = 'float ragged = fbm(vBind * 34.0);'
export const SOAK = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.008, 0.006) * (0.45 + ragged), soaked * 0.94);'

const target = new THREE.Vector3()
const pole = new THREE.Vector3()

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
      body.bendArm(side, stage.place(target, hand), stage.offset(pole, [0, outward, -0.4]))
      body.bendLeg(side, stage.place(target, foot), stage.offset(pole, [0, outward * 0.4, 1]))
    }
    body.root.updateMatrixWorld(true)
  }
}

import * as THREE from 'three'
import type { Character } from './character.ts'

type Offset = readonly [outward: number, up: number, out: number]

const paired = ['InnerEyebrow', 'OuterEyebrow', 'EyeBlinkTop', 'EyeBlinkBottom', 'Upperlip', 'MouthBottom', 'MouthCorner', 'Cheek'] as const
const single = ['MMiddleEyebrow', 'MUpperLip', 'MBottomLip', 'MNose', 'MJaw', 'MTongue'] as const
type Part = (typeof paired)[number] | (typeof single)[number]

export type Expression = { parts: Partial<Record<Part, Offset>>; eyes: number; jaw: number }

type Joint = { bone: THREE.Object3D; rest: THREE.Vector3; toParent: THREE.Matrix3; outward: number; part: Part }

const LIMIT = 0.62
const offset = new THREE.Vector3()
const aim = new THREE.Vector3()
const eye = new THREE.Vector3()
const ahead = new THREE.Vector3()
const swing = new THREE.Quaternion()
const world = new THREE.Quaternion()
const still = new THREE.Quaternion()

export class Face {
  private readonly character: Character
  private readonly joints: Joint[] = []
  private readonly eyes: { bone: THREE.Object3D; rest: THREE.Quaternion; ahead: THREE.Vector3 }[] = []
  private readonly jaw: THREE.Object3D
  private readonly jawRest: THREE.Quaternion

  constructor(character: Character) {
    this.character = character
    character.root.updateMatrixWorld(true)
    for (const part of paired) for (const side of ['L', 'R']) this.join(part, `${side}${part}`)
    for (const part of single) this.join(part, part)
    for (const side of ['L', 'R']) {
      const bone = character.bone(`${side}Eye`)
      const inverse = bone.getWorldQuaternion(new THREE.Quaternion()).invert()
      this.eyes.push({ bone, rest: bone.quaternion.clone(), ahead: new THREE.Vector3(0, 0, 1).applyQuaternion(inverse) })
    }
    this.jaw = character.bone('MJaw')
    this.jawRest = this.jaw.quaternion.clone()
  }

  private join(part: Part, name: string) {
    const bone = this.character.bone(name)
    if (bone === this.character.root) return
    const toParent = new THREE.Matrix3().setFromMatrix4(bone.parent!.matrixWorld).invert()
    const x = bone.getWorldPosition(new THREE.Vector3()).x
    this.joints.push({ bone, rest: bone.position.clone(), toParent, outward: part.startsWith('M') && single.includes(part as never) ? 1 : Math.sign(x), part })
  }

  wear({ parts, eyes, jaw }: Expression, amount = 1) {
    for (const { bone, rest, toParent, outward, part } of this.joints) {
      const [x, y, z] = parts[part] ?? [0, 0, 0]
      bone.position.copy(rest).add(offset.set(x * outward, y, z).multiplyScalar(amount).applyMatrix3(toParent))
    }
    for (const { bone } of this.eyes) bone.scale.setScalar(1 + (eyes - 1) * amount)
    this.jaw.quaternion.copy(this.jawRest).multiply(swing.setFromAxisAngle(ahead.set(0, 0, 1), jaw * amount))
  }

  gaze(at: THREE.Vector3, strength = 1) {
    for (const { bone, rest, ahead: front } of this.eyes) {
      bone.quaternion.copy(rest)
      bone.updateWorldMatrix(true, false)
      bone.getWorldQuaternion(world)
      bone.getWorldPosition(eye)
      aim.copy(at).sub(eye).normalize()
      ahead.copy(front).applyQuaternion(world)
      swing.setFromUnitVectors(ahead, aim)
      const turn = 2 * Math.acos(Math.min(1, Math.abs(swing.w)))
      if (turn > LIMIT) swing.slerp(still.identity(), 1 - LIMIT / turn)
      swing.slerp(still.identity(), 1 - strength)
      const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()
      bone.quaternion.copy(parent.multiply(swing).multiply(world))
    }
  }
}

import * as THREE from 'three'
import type { Cast } from '../character.ts'
import { Grafted, draft } from './grafted.ts'

const blueprint = draft(
  {
    face: { eyes: 1.14, jaw: 0.34, parts: { EyeBlinkTop: [0, 0.009, 0], EyeBlinkBottom: [0, -0.007, 0], InnerEyebrow: [0, 0.012, 0], MouthCorner: [-0.006, -0.012, 0], Cheek: [-0.01, -0.004, -0.006] } },
    iris: 0.0046,
    pupil: 0.0012,
    crook: 1,
    rot: 0.5,
    neck: 2.1,
    arm: 1,
    leg: 1,
    finger: 1,
    head: 1.08,
    size: 1.12,
    stoop: 0,
    cock: 0,
    reversed: false,
    nerves: 1.3,
    stutter: 0,
  },
  [
    { isHand: true, x: 0.6, z: 1.08, parent: 'Spine2', anchor: [0.17, 1.42, -0.03], lengths: [0.72, 1], girth: 0.74 },
    { isHand: true, x: 1.12, z: 0.5, parent: 'Spine1', anchor: [0.12, 1.25, -0.02], lengths: [0.78, 1.08], girth: 0.66 },
    { isHand: true, x: 1.14, z: -0.22, parent: 'Spine', anchor: [0.11, 1.08, -0.02], lengths: [0.8, 1.1], girth: 0.66 },
    { isHand: false, x: 0.72, z: -1, parent: 'Pelvis', anchor: [0.1, 0.92, 0], lengths: [0.8, 1.02], girth: 0.76 },
  ],
  { hasRags: true },
)

const RIDE = { calm: 0.78, still: 0.6, hang: 0.62, slump: 0.24 }
const supine = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)))
const ahead = new THREE.Vector3(0, -0.05, 1).normalize()
const forward = new THREE.Vector3(0, 0, 1)
const upward = new THREE.Vector3(0, 1, 0)

export class Spider extends Grafted {
  constructor(assets: Cast) {
    super(assets, blueprint)
  }

  protected pose() {
    const above = THREE.MathUtils.smoothstep(this.surface, 0.6, 2)
    const { roll, nod } = this.twitch(1.4)
    const { lerp } = THREE.MathUtils
    this.layTrunk(this.surface + lerp(lerp(lerp(RIDE.still, RIDE.calm, this.haste), RIDE.slump, this.slump), -RIDE.hang, above), 0.3, supine)
    this.tilt(this.bone(''), -0.34)
    this.tilt(this.bone('Spine'), 0.14 + Math.sin(this.breath * 2.1) * 0.02)
    this.tilt(this.bone('Spine1'), 0.34)
    this.tilt(this.bone('Spine2'), 0.3)
    this.tilt(this.bone('Neck'), 0.2)
    if (!this.isStunned) this.aimHead(2.7, ahead)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll * 2.4, forward)
    this.limbs.forEach((_, i) => this.plant(i, above > 0.5 ? -1 : 1))
  }

  private plant(index: number, bent: number) {
    const { fingers, normal, pole } = this
    const { towards, isWall } = this.footing.hold(index, this.floor, this.surface, bent, this.target)
    fingers.set(Math.sin(towards), 0, Math.cos(towards))
    normal.set(0, bent, 0)
    pole.copy(fingers).multiplyScalar(0.3).addScaledVector(upward, bent)
    if (isWall) {
      normal.copy(fingers).negate()
      fingers.set(0, bent, 0)
    }
    this.grip(index)
  }
}

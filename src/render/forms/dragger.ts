import * as THREE from 'three'
import type { Cast } from '../character.ts'
import { Grafted, draft } from './grafted.ts'

const blueprint = draft(
  {
    face: { eyes: 1.22, jaw: 0.42, parts: { EyeBlinkTop: [0, 0.01, 0], EyeBlinkBottom: [0, -0.008, 0], InnerEyebrow: [0, -0.006, 0], MouthCorner: [-0.01, 0.004, 0], Cheek: [-0.012, -0.004, -0.006] } },
    iris: 0.004,
    pupil: 0.001,
    crook: 1,
    rot: 0.6,
    neck: 2.2,
    arm: 1,
    leg: 1,
    finger: 1,
    head: 1.08,
    size: 1.14,
    stoop: 0,
    cock: -0.35,
    reversed: false,
    nerves: 1.8,
    stutter: 0,
  },
  [
    { isHand: true, x: 0.42, z: 1.22, parent: 'Spine2', anchor: [0.18, 1.42, -0.03], lengths: [0.66, 0.92], girth: 0.78 },
    { isHand: false, x: 0.16, z: -1.5, parent: 'Pelvis', anchor: [0.1, 0.92, 0], lengths: [0.56, 0.62], girth: 0.7 },
  ],
  { stride: 1.5 },
)

const BELLY = 0.2
const TRAIL = 1.32
const LIMP = 0.09
const prone = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.5)
const ahead = new THREE.Vector3(0, 0.12, 1).normalize()
const forward = new THREE.Vector3(0, 0, 1)
const upward = new THREE.Vector3(0, 1, 0)
const from = new THREE.Vector3()

export class Dragger extends Grafted {
  private readonly heels: (THREE.Vector3 | undefined)[] = []

  constructor(assets: Cast) {
    super(assets, blueprint)
  }

  protected pose() {
    const { roll, nod } = this.twitch(1.2)
    const lift = 1 - this.slump
    this.layTrunk(this.surface + BELLY * (0.8 + 0.2 * lift), 0.55, prone)
    this.tilt(this.bone('Spine1'), -0.16 * lift)
    this.tilt(this.bone('Spine2'), -0.26 * lift + Math.sin(this.breath * 3) * 0.015)
    this.tilt(this.bone('Neck'), -0.4 * lift)
    if (!this.isStunned) this.aimHead(2.6, ahead)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll * 1.6 + this.shape.cock, forward)
    this.limbs.forEach(({ isHand }, i) => (isHand ? this.pull(i) : this.trail(i)))
  }

  private pull(index: number) {
    const { fingers, normal, pole } = this
    const { towards } = this.footing.hold(index, this.floor, this.surface, 1, this.target)
    this.target.setY(this.root.position.y + this.surface + (this.target.y - this.root.position.y - this.surface) * 0.7)
    normal.copy(upward)
    fingers.set(Math.sin(towards), 0, Math.cos(towards))
    pole.set(index % 2 ? -0.45 : 0.45, 1, -0.1).applyQuaternion(this.heading)
    this.grip(index)
  }

  private trail(index: number) {
    const { fingers, normal, pole, root, heading, target } = this
    const outward = index % 2 ? -1 : 1
    from.set(0.12 * outward, 0, -0.55).applyQuaternion(heading).add(root.position)
    const heel = (this.heels[index] ??= new THREE.Vector3(Infinity, 0, 0))
    if (heel.distanceTo(from) > TRAIL * 2) heel.set(0.3 * outward, 0, -2).applyQuaternion(heading).add(root.position)
    heel.setY(from.y)
    fingers.subVectors(heel, from)
    if (fingers.length() > TRAIL) heel.copy(from).addScaledVector(fingers.normalize(), TRAIL)
    fingers.subVectors(heel, from).normalize()
    target.copy(heel).setY(root.position.y + this.surface + LIMP)
    normal.set(outward, 0.5, 0).applyQuaternion(heading).addScaledVector(fingers, -fingers.dot(normal)).normalize()
    pole.set(outward * 0.8, 0.25, 0).applyQuaternion(heading)
    this.grip(index)
  }
}

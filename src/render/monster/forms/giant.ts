import * as THREE from 'three'
import { passages } from '../../../../shared/map/building.ts'
import type { Cast } from '../../characters/character.ts'
import { Grafted, draft } from './grafted.ts'
import { AHEAD } from '../../engine/geometry.ts'
import { distance } from '../../../../shared/common/math.ts'

const blueprint = draft(
  {
    face: { eyes: 1.2, jaw: 0.12, parts: { EyeBlinkTop: [0, 0.007, 0], EyeBlinkBottom: [0, -0.009, 0], InnerEyebrow: [0, 0.016, 0], MouthCorner: [0.004, -0.014, 0], Cheek: [-0.012, -0.012, -0.004] } },
    iris: 0.0052,
    pupil: 0.0044,
    crook: 1,
    rot: 0.35,
    neck: 3,
    arm: 1,
    leg: 1,
    finger: 1,
    head: 1.1,
    size: 1.2,
    stoop: 0,
    cock: 0.5,
    reversed: false,
    nerves: 0.5,
    stutter: 0,
  },
  [
    { isHand: true, x: 0.42, z: 0.95, parent: 'Spine2', anchor: [0.18, 1.42, -0.03], lengths: [1.1, 1.3], girth: 0.72 },
    { isHand: false, x: 0.24, z: -0.1, parent: 'Pelvis', anchor: [0.1, 0.92, 0], lengths: [1.16, 1.2], girth: 0.72 },
  ],
  { stride: 2.1 },
)

const HIPS = { upright: 2.32, doorway: 1.55, slump: 0.95 }
const DOORWAY = { near: 0.7, far: 2 }
const DANGLE = { rise: 0.42, ahead: 0.62, aside: 0.4, sway: 0.09 }
const GRASP = { near: 2, far: 5, height: 1.35, short: 0.55 }
const lie = new THREE.Quaternion()
const ahead = new THREE.Vector3(0, -0.25, 1).normalize()
const eye = new THREE.Vector3()
const { lerp, smoothstep } = THREE.MathUtils

export class Giant extends Grafted {
  private bow = 0
  private readonly eye = new THREE.Vector3()

  constructor(assets: Cast) {
    super(assets, blueprint)
  }

  override watch(at: THREE.Vector3 | null, strength = 1) {
    super.watch(at, strength)
    if (at) this.eye.copy(at)
  }

  protected pose() {
    const { x, z } = this.root.position
    const nearest = Math.min(...passages.filter(({ floor }) => floor === this.floor).map((door) => Math.hypot(door.x - x, door.z - z)))
    this.bow += (1 - smoothstep(nearest, DOORWAY.near, DOORWAY.far) - this.bow) * 0.25
    const fold = Math.max(this.bow, this.slump)
    const { roll, nod } = this.twitch()
    this.layTrunk(this.surface + lerp(lerp(HIPS.upright, HIPS.doorway, this.bow), HIPS.slump, this.slump), 0.25, lie)
    this.tilt(this.bone(''), 0.34 + fold * 0.45)
    this.tilt(this.bone('Spine'), 0.4 + Math.sin(this.breath * 0.9) * 0.02)
    this.tilt(this.bone('Spine1'), 0.5)
    this.tilt(this.bone('Spine2'), 0.6)
    this.tilt(this.bone('Neck'), 1.1 - fold * 0.5)
    if (!this.isStunned) this.aimHead(2.4, ahead)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll + this.shape.cock, AHEAD)
    this.limbs.forEach(({ isHand }, i) => (isHand ? this.dangle(i) : this.tread(i)))
  }

  private tread(index: number) {
    const { towards } = this.footing.hold(index, this.floor, this.surface, 1, this.target)
    this.normal.set(0, 1, 0)
    this.fingers.copy(AHEAD).applyQuaternion(this.heading)
    this.pole.copy(this.fingers).addScaledVector(eye.set(Math.sin(towards), 0, Math.cos(towards)), 0.2)
    this.grip(index)
  }

  private dangle(index: number) {
    const { target, normal, fingers, pole, root, heading } = this
    const outward = index % 2 ? -1 : 1
    const sway = Math.sin(this.breath * 0.8 + index * 2) * DANGLE.sway
    target.set(DANGLE.aside * outward, DANGLE.rise, DANGLE.ahead + sway).applyQuaternion(heading).add(root.position)
    target.y += this.surface
    const away = distance(this.eye, root.position)
    const grasp = this.watching * (1 - smoothstep(away, GRASP.near, GRASP.far)) * (1 - this.slump) * (index % 2 ? 1 : 0.45)
    eye.copy(this.eye).sub(root.position).setY(0).multiplyScalar(1 - GRASP.short / Math.max(away, GRASP.short)).add(root.position)
    eye.y += GRASP.height
    target.lerp(eye, grasp)
    fingers.copy(AHEAD).applyQuaternion(heading).multiplyScalar(0.35 + grasp).setY(grasp * 0.5 - 0.8 * (1 - grasp)).normalize()
    normal.set(0, 1, 0).addScaledVector(fingers, -fingers.y).normalize()
    pole.set(outward, 0.3, -0.6).applyQuaternion(heading)
    this.grip(index)
  }
}

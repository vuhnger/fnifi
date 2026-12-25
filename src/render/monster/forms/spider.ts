import * as THREE from 'three'
import { type Side, facings } from '../../../../shared/map/surfaces.ts'
import type { Cast } from '../../characters/character.ts'
import { Footholds, type Tread } from './footholds.ts'
import { Grafted, draft } from './grafted.ts'
import { AHEAD } from '../../engine/geometry.ts'
import { supine } from '../pantemannen.ts'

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
    { isHand: true, x: 0.62, z: 1.36, parent: 'Spine2', anchor: [0.17, 1.42, -0.03], lengths: [0.72, 1.04], girth: 0.74 },
    { isHand: true, x: 1.3, z: 0.62, parent: 'Spine1', anchor: [0.12, 1.25, -0.02], lengths: [0.74, 1.06], girth: 0.66 },
    { isHand: true, x: 1.34, z: -0.3, parent: 'Spine', anchor: [0.11, 1.08, -0.02], lengths: [0.76, 1.08], girth: 0.66 },
    { isHand: false, x: 0.86, z: -1.18, parent: 'Pelvis', anchor: [0.1, 0.92, 0], lengths: [0.76, 1.02], girth: 0.76 },
  ],
  { hasRags: true },
)

const RIDE = { moving: 0.5, still: 0.36, slump: 0.2 }
const TREAD: Tread = { stride: [0.5, 1.15], swing: [0.2, 0.085], lift: 0.3 }
const TURN_RATE = 10
const LEAN = { share: 0.3, most: 0.14 }
const FEELER = { after: 0.6, every: 1.7, seconds: 0.9, height: 0.5, reach: 0.18, tremor: 0.02 }
const KNEE_OUT = 0.35
const DRIFT = 0.2
const ahead = new THREE.Vector3(0, -0.05, 1).normalize()

export class Spider extends Grafted {
  side: Side = 'up'
  private readonly footholds: Footholds
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly forward = new THREE.Vector3(0, 0, 1)
  private readonly motion = new THREE.Vector3()
  private readonly attitude = new THREE.Quaternion()
  private readonly lean = new THREE.Vector3()
  private readonly basis = new THREE.Matrix4()
  private last: THREE.Vector3 | null = null
  private stillFor = 0

  constructor(assets: Cast) {
    super(assets, blueprint)
    this.root.rotation.order = 'YXZ'
    this.footholds = new Footholds(blueprint.homes, TREAD)
  }

  override update(dt: number, speed = 0) {
    this.turn(dt, this.root.rotation.y)
    this.stillFor = speed > 0.1 ? 0 : this.stillFor + dt
    super.update(dt, speed)
  }

  private turn(dt: number, yaw: number) {
    const { root, up, forward, motion, attitude, basis } = this
    const isFresh = !this.last || this.last.distanceTo(root.position) > 2
    if (isFresh) motion.set(0, 0, 0)
    else if (dt > 0) motion.lerp(new THREE.Vector3().subVectors(root.position, this.last!).divideScalar(dt), Math.min(1, dt * 14))
    this.last = (this.last ?? new THREE.Vector3()).copy(root.position)
    const before = up.clone()
    up.set(...facings[this.side])
    const heading = this.side === 'up' || this.side === 'down' ? new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)) : motion.length() > DRIFT ? motion.clone() : forward.clone()
    heading.projectOnPlane(up)
    if (heading.length() < 0.1) heading.copy(before).projectOnPlane(up)
    if (heading.length() < 0.1) heading.set(0, 1, 0)
    forward.copy(heading.normalize())
    const wanted = new THREE.Quaternion().setFromRotationMatrix(basis.makeBasis(new THREE.Vector3().crossVectors(up, forward), up, forward))
    if (isFresh) attitude.copy(wanted)
    else attitude.slerp(wanted, 1 - Math.exp(-dt * TURN_RATE))
    root.quaternion.copy(attitude)
  }

  protected override moveFeet(dt: number) {
    const { root, lean, footholds } = this
    footholds.update(dt, root.position, this.attitude)
    const wanted = footholds.center.clone().sub(root.position).applyQuaternion(this.attitude.clone().invert()).multiplyScalar(LEAN.share).clampLength(0, LEAN.most)
    lean.lerp(wanted, Math.min(1, dt * 9))
  }

  protected pose() {
    const { roll, nod } = this.twitch(1.4)
    const { lerp } = THREE.MathUtils
    const breath = Math.sin(this.breath * 2.1)
    this.layTrunk(lerp(lerp(RIDE.still, RIDE.moving, this.haste), RIDE.slump, this.slump) + breath * 0.008, 0.3 - this.lean.z, supine)
    this.tilt(this.bone(''), -0.12 - this.haste * 0.1)
    this.tilt(this.bone(''), this.lean.x * 1.2, AHEAD)
    this.tilt(this.bone('Spine'), 0.1 + breath * 0.02)
    this.tilt(this.bone('Spine1'), 0.2)
    this.tilt(this.bone('Spine2'), 0.2)
    this.tilt(this.bone('Neck'), 0.2)
    if (!this.isStunned) this.aimHead(2.7, ahead)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll * 2.4, AHEAD)
    this.limbs.forEach((_, i) => this.plant(i))
  }

  private feeling(index: number) {
    const since = this.stillFor - FEELER.after
    if (this.isStunned || since < 0 || index !== Math.floor(since / FEELER.every) % 2) return 0
    return Math.sin(Math.PI * Math.min(1, (since % FEELER.every) / FEELER.seconds))
  }

  private plant(index: number) {
    const { fingers, normal, pole, target, root } = this
    this.footholds.hold(index, target, normal)
    const raised = this.feeling(index)
    if (raised > 0) {
      const tremor = Math.sin(this.breath * 43) * FEELER.tremor
      target.addScaledVector(this.up, raised * FEELER.height + tremor * raised).addScaledVector(this.forward, raised * FEELER.reach)
    }
    const outward = pole.subVectors(target, root.position).projectOnPlane(this.up).normalize()
    fingers.copy(outward).projectOnPlane(normal)
    if (fingers.length() < 0.4) fingers.copy(this.up).projectOnPlane(normal)
    fingers.normalize()
    pole.multiplyScalar(KNEE_OUT).add(this.up)
    this.grip(index)
  }
}

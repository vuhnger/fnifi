import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import type { FollowerState } from '../../../shared/game/state.ts'
import type { Cast } from '../characters/character.ts'
import type { Side } from '../characters/limb.ts'
import { isStill } from '../characters/motion.ts'
import type { Uniforms } from '../characters/skin.ts'
import { Creature } from './creature.ts'
import { type Curl, curlFingers, measureCurls } from '../characters/fingers.ts'
import { frozenBody, patchFrozenHead } from './frozenSkin.ts'
import { sewParka } from './parka.ts'
import type { Shape } from './variants.ts'

type Point = readonly [number, number, number]
type Bearing = { stoop: number; nod: number; hand: Point; elbow: Point }

const shape: Shape = {
  face: { eyes: 0.98, jaw: 0.07, parts: { EyeBlinkTop: [0, -0.0022, 0], EyeBlinkBottom: [0, -0.0022, 0], InnerEyebrow: [0, 0.006, 0], MouthCorner: [0.005, -0.002, -0.004], Upperlip: [0.006, 0.009, -0.002], MUpperLip: [0, 0.009, -0.002], MouthBottom: [0.006, -0.008, -0.002], MBottomLip: [0, -0.009, -0.002], Cheek: [0, 0.003, -0.003] } },
  iris: 0.0062,
  pupil: 0,
  crook: 0,
  rot: 0,
  neck: 1,
  arm: 1.04,
  leg: 1,
  finger: 1.12,
  head: 1,
  size: 1.03,
  stoop: 0.12,
  cock: 0.05,
  reversed: false,
  nerves: 0.12,
  stutter: 0.07,
}

const hanging: Bearing = { stoop: 0.14, nod: -0.05, hand: [0.33, 0.86, 0.2], elbow: [0.9, 0.1, -0.5] }
const bearings: Record<FollowerState, Bearing> = {
  absent: hanging,
  follow: hanging,
  leave: hanging,
  lit: { stoop: 0.05, nod: 0, hand: [0.35, 0.9, 0.16], elbow: [0.9, 0.1, -0.5] },
  reach: { stoop: 0.3, nod: -0.2, hand: [0.13, 1.47, 0.52], elbow: [0.9, -0.5, 0] },
}
const CLAW = [0.35, 0.65, 0.5]
const STIFFNESS = 3.5

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const world = new THREE.Quaternion()

export class Follower extends Creature {
  readonly sight = new THREE.Vector3()
  private readonly curls: Curl[]
  private readonly now = { stoop: hanging.stoop, nod: hanging.nod, hand: new THREE.Vector3(...hanging.hand), elbow: new THREE.Vector3(...hanging.elbow) }
  private state: FollowerState = 'follow'

  constructor(assets: Cast) {
    super(assets, 'student1', frozenBody, shape)
    this.root.add(...sewParka(this))
    this.curls = (['L', 'R'] as const).flatMap((side) => measureCurls(this, side, (finger) => CLAW.map((angle) => angle * (0.8 + finger * 0.12))))
    this.reshape(shape)
    this.bound()
  }

  protected override patchHead(material: THREE.Material, uniforms: Uniforms) {
    patchFrozenHead(material, uniforms)
  }

  act(state: FollowerState) {
    this.state = state
  }

  override update(dt: number, speed = 0) {
    this.play(isStill(speed) ? 'idle' : 'walk')
    const share = approach(dt, STIFFNESS)
    const wanted = bearings[this.state]
    for (const key of ['stoop', 'nod'] as const) this.now[key] += (wanted[key] - this.now[key]) * share
    for (const key of ['hand', 'elbow'] as const) this.now[key].lerp(target.set(...wanted[key]), share)
    super.update(dt, speed)
  }

  protected pose() {
    this.tilt(this.bone('Spine1'), this.now.stoop)
    this.tilt(this.bone('Head'), this.now.nod)
    this.aimHead(1.2)
    this.tilt(this.bone('Head'), this.shape.cock + this.twitch().roll, new THREE.Vector3(0, 0, 1))
    this.root.updateMatrixWorld(true)
    this.reach('L', 1)
    this.reach('R', -1)
    this.straightenWrists()
    curlFingers(this.curls)
  }

  private reach(side: Side, outward: number) {
    const { hand, elbow } = this.now
    this.root.localToWorld(target.set(hand.x * outward, hand.y, hand.z))
    pole.set(elbow.x * outward, elbow.y, elbow.z).applyQuaternion(this.root.getWorldQuaternion(world))
    this.bendArm(side, target, pole)
  }
}

import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import type { WatchmanState } from '../../../shared/game/state.ts'
import type { Cast } from '../characters/character.ts'
import type { Expression } from '../characters/face.ts'
import { bendLimb } from '../characters/limb.ts'
import { patchSkin, type Uniforms } from '../characters/skin.ts'
import { Creature } from './creature.ts'
import { type Curl, curlFingers, measureCurls, measurePalm } from './fingers.ts'
import { createLantern, LENS_AT } from './lantern.ts'
import { cloth, sewUniform, skin } from './uniform.ts'
import type { Shape } from './variants.ts'

const asleep: Expression = { eyes: 1, jaw: 0, parts: { EyeBlinkTop: [0, -0.0085, 0], EyeBlinkBottom: [0, 0.0015, 0] } }
const awake: Expression = { eyes: 1.02, jaw: 0, parts: { EyeBlinkTop: [0, 0.0055, 0], EyeBlinkBottom: [0, -0.003, 0] } }

const shape: Shape = {
  face: asleep,
  iris: 0.004,
  pupil: 0.001,
  crook: 0,
  rot: 0.3,
  neck: 1.12,
  arm: 1.02,
  leg: 1,
  finger: 1.12,
  head: 1,
  size: 1.06,
  stoop: 0.02,
  cock: 0,
  reversed: false,
  nerves: 0,
  stutter: 0,
}

const FIST = [1.2, 1.5, 0.9]
const FOLLOW = 7
const BRISK_SPEED = 2.4
const lowered = new THREE.Vector3(-0.3, 0.92, 0.2)
const raised = new THREE.Vector3(-0.24, 1.32, 0.42)
const AHEAD_OF_HIM = new THREE.Vector3(0, -0.06, 1)

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const world = new THREE.Quaternion()

export class Watchman extends Creature {
  private readonly lantern = createLantern()
  private readonly curls: Curl[]
  private readonly hand = lowered.clone()
  private readonly grip: THREE.Vector3
  private isAwake = false

  constructor(assets: Cast) {
    super(assets, 'pantemannen', cloth, shape)
    this.root.add(sewUniform(this), this.lantern)
    this.curls = measureCurls(this, 'R', () => FIST)
    const { hand, fingers, palm } = measurePalm(this, 'R')
    this.grip = this.bone('R_Hand').worldToLocal(hand.addScaledVector(fingers, 0.088).addScaledVector(palm, 0.03))
    this.reshape({ ...shape })
    this.bound()
  }

  protected override patchHead(material: THREE.Material, uniforms: Uniforms) {
    patchSkin(material, uniforms, skin)
  }

  act(state: WatchmanState) {
    this.isAwake = state === 'approach' || state === 'receipt'
    this.shape.face = this.isAwake ? awake : asleep
  }

  lensPosition(out: THREE.Vector3) {
    return this.lantern.localToWorld(out.copy(LENS_AT))
  }

  override update(dt: number, speed = 0) {
    this.hand.lerp(this.isAwake ? raised : lowered, approach(dt, FOLLOW))
    this.play(speed < 0.12 ? 'idle' : speed < BRISK_SPEED ? 'walk' : 'hunt')
    super.update(dt, speed)
  }

  protected pose() {
    this.stand()
    if (!this.watching) this.aimHead(1.1, AHEAD_OF_HIM)
    this.root.getWorldQuaternion(world)
    pole.set(-0.5, -0.8, -0.5).applyQuaternion(world)
    this.root.localToWorld(target.copy(this.hand))
    const hand = this.bone('R_Hand')
    bendLimb(this.bone('R_UpperArm'), this.bone('R_Forearm'), hand, target, pole)
    curlFingers(this.curls)
    hand.updateWorldMatrix(true, true)
    this.root.worldToLocal(hand.localToWorld(this.lantern.position.copy(this.grip)))
    this.lantern.updateMatrixWorld(true)
  }
}

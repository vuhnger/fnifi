import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import type { PossessionState } from '../../../shared/game/state.ts'
import type { Look } from '../../../shared/player/look.ts'
import type { Cast } from '../characters/character.ts'
import { bendLimb } from '../characters/limb.ts'
import type { ClipName } from '../engine/assets.ts'
import { AHEAD, UP } from '../engine/geometry.ts'
import { Wearer } from '../player/wearer.ts'

type Stance = { arch: number; nod: number; roll: number; turn: number; jaw: number; lift: number; tremor: number; clip: ClipName | null }

const STANCES: Record<PossessionState, Stance> = {
  waking: { arch: 0.1, nod: 0.75, roll: 0.35, turn: 0, jaw: 0.5, lift: 0, tremor: 0.3, clip: 'idle' },
  hunt: { arch: -0.5, nod: -0.62, roll: 0.5, turn: 0.2, jaw: 1.25, lift: 1, tremor: 0.5, clip: null },
  search: { arch: -0.16, nod: -0.1, roll: 0.75, turn: 1.15, jaw: 0.7, lift: 0.6, tremor: 0.6, clip: 'idle' },
  stunned: { arch: -1.05, nod: -0.7, roll: 0.2, turn: 0, jaw: 1.4, lift: 1, tremor: 1.6, clip: 'crouch' },
  gloat: { arch: 0.62, nod: -0.42, roll: 0.7, turn: 0, jaw: 1.5, lift: 0.5, tremor: 1, clip: 'idle' },
}
const FRAME_SECONDS = 1 / 11
const RUN_SPEED = 3.4
const FOLLOW = 5
const TURN_SECONDS = 0.7
const PALLOR = new THREE.Color(0.27, 0.29, 0.27)
const ROLLED_BACK = 0.85
const STRETCH = { neck: 1.45, forearm: 1.2, hand: 1.28 }
const ELBOW = { out: 0.34, up: 1.12, ahead: 0.24 }
const LIMP_WRIST = 1.5
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const facing = new THREE.Quaternion()

export class Possessed extends Wearer {
  private readonly stretched: { bone: THREE.Object3D; length: THREE.Vector3 }[]
  private readonly eyes: { bone: THREE.Object3D; rest: THREE.Quaternion }[]
  private readonly now = { ...STANCES.waking }
  private state: PossessionState = 'waking'
  private pending = 0
  private time = 0

  constructor(assets: Cast, look: Look) {
    super(assets, look)
    for (const { color } of this.materials) color.multiply(PALLOR)
    const stretch = (name: string, by: number) => ({ bone: this.bone(name), length: this.bone(name).position.clone().multiplyScalar(by) })
    this.stretched = [stretch('Head', STRETCH.neck), ...['L', 'R'].flatMap((side) => [stretch(`${side}_Forearm`, STRETCH.forearm), stretch(`${side}_Hand`, STRETCH.hand)])]
    this.eyes = ['LEye', 'REye'].map((name) => ({ bone: this.bone(name), rest: this.bone(name).quaternion.clone() }))
  }

  act(state: PossessionState) {
    this.state = state
  }

  override update(dt: number, speed = 0) {
    this.pending += dt
    this.time += dt
    if (this.pending < FRAME_SECONDS) return
    this.settle(approach(this.pending, FOLLOW))
    const { clip, jaw } = STANCES[this.state]
    this.play(clip ?? (speed > RUN_SPEED ? 'run' : 'shamble'))
    this.mouth = jaw
    super.update(this.pending, speed)
    this.pending = 0
    this.contort()
  }

  private settle(share: number) {
    const wanted = STANCES[this.state]
    for (const key of ['arch', 'nod', 'roll', 'turn', 'lift', 'tremor'] as const) this.now[key] = THREE.MathUtils.lerp(this.now[key], wanted[key], share)
  }

  private contort() {
    const { arch, nod, roll, turn, lift, tremor } = this.now
    const shudder = (Math.random() - 0.5) * tremor
    const side = Math.floor(this.time / TURN_SECONDS) % 2 ? 1 : -1
    for (const { bone, length } of this.stretched) bone.position.copy(length)
    this.tilt(this.bone('Spine'), arch * 0.35)
    this.tilt(this.bone('Spine1'), arch * 0.65 + shudder * 0.06)
    this.tilt(this.bone('Neck'), nod * 0.6)
    this.tilt(this.bone('Head'), nod * 0.6 + shudder * 0.16)
    this.tilt(this.bone('Head'), turn * side, UP)
    this.tilt(this.bone('Head'), roll + shudder * 0.2, AHEAD)
    this.root.updateMatrixWorld(true)
    if (lift > 0.05) for (const [hand, outward] of [['L', 1], ['R', -1]] as const) this.draw(hand, outward, lift)
    for (const { bone, rest } of this.eyes) {
      bone.quaternion.copy(rest)
      this.tilt(bone, -ROLLED_BACK)
    }
  }

  private draw(side: 'L' | 'R', outward: number, lift: number) {
    const hand = this.bone(`${side}_Hand`)
    hand.getWorldPosition(target)
    this.root.worldToLocal(target).lerp(pole.set(outward * ELBOW.out, ELBOW.up + outward * 0.09, ELBOW.ahead), lift)
    this.root.localToWorld(target)
    pole.set(outward * 0.9, -0.3, -0.8).applyQuaternion(this.root.getWorldQuaternion(facing))
    bendLimb(this.bone(`${side}_UpperArm`), this.bone(`${side}_Forearm`), hand, target, pole)
    this.tilt(hand, LIMP_WRIST * lift)
  }
}

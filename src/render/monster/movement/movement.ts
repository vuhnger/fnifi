import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import type { Character } from '../../characters/character.ts'
import type { Side } from '../../characters/limb.ts'
import { isRunning } from '../../characters/motion.ts'
import type { Assets, ClipName } from '../../engine/assets.ts'
import { AHEAD, UP } from '../../engine/geometry.ts'
import type { Shape } from '../variants.ts'
import { Clip } from './clip.ts'
import { type Ground, type Plan, Step, blendPlans } from './footwork.ts'
import { Limbs, sides } from './limbs.ts'

type Mood = { shape: Shape; frenzy: number; gallop: number; speed: number; eye: THREE.Vector3 | null }

const { lerp, damp, clamp } = THREE.MathUtils
const RUN_STRIDE = 2.35
const GALLOP_STRIDE = 2.2
const MOST_STRIDES_PER_SECOND = 2.6
const LEG_LENGTH = 0.86
const HEAD_SHARE = { walk: 0.957, run: 0.778, haste: 0.102 }
const BLEND_SECONDS = 0.2
const LEAP = 1.2

const WALK: Plan = { at: 0, duty: 0.64, out: 0.035, ahead: 0, toe: 0.02, lift: 0.05, push: 0.75, strike: 0.18, roll: 0 }
const RUN: Plan = { at: 0, duty: 0.33, out: 0.05, ahead: -0.06, toe: 0.02, lift: 0.3, push: 1.15, strike: 0.05, roll: 0 }
const GALLOP: Plan = { at: 0, duty: 0.34, out: 0.17, ahead: 0.05, toe: 0.3, lift: 0.24, push: 1.1, strike: -0.5, roll: 0.5 }
const PAWS: Plan = { at: 0, duty: 0.32, out: 0.2, ahead: 0.3, toe: 0.1, lift: 0.2, push: 0, strike: 0, roll: 0 }
const PAW_BEATS = { L: 0.52, R: 0.64 }

const head = new THREE.Vector3()
const blended = new THREE.Quaternion()
const isArm = ({ name }: THREE.Object3D) => /Clavicle|Arm|Forearm|Hand/.test(name)

export const strideAt = (speed: number) => (isRunning(speed) ? Math.max(RUN_STRIDE, speed / MOST_STRIDES_PER_SECOND) : lerp(1.2, 1.55, Math.min(1, speed / 3)))

export class Movement {
  private readonly figure: Character
  private readonly limbs: Limbs
  private readonly clips = new Map<ClipName, Clip>()
  private readonly sources: Assets['clips']
  private readonly bones: { bone: THREE.Object3D; loose: THREE.Quaternion; stood: THREE.Quaternion }[] = []
  private readonly hips = { loose: new THREE.Vector3(), stood: new THREE.Vector3() }
  private readonly feet = { L: new Step(1), R: new Step(-1) }
  private readonly paws = { L: new Step(1), R: new Step(-1) }
  private readonly last = new THREE.Vector3()
  private isPosed = false
  private weight = 0
  private phase = 0
  private running = 0
  private prone = 0
  private sprinted = 0
  private height = 0

  constructor(figure: Character, clips: Assets['clips']) {
    this.figure = figure
    this.sources = clips
    this.limbs = new Limbs(figure)
    figure.bone('').traverse((bone) => this.bones.push({ bone, loose: new THREE.Quaternion(), stood: new THREE.Quaternion() }))
  }

  hold() {
    for (const { bone, loose } of this.bones) loose.copy(bone.quaternion)
    this.hips.loose.copy(this.figure.bone('').position)
  }

  release() {
    if (!this.isPosed) return
    this.isPosed = false
    for (const { bone, loose } of this.bones) bone.quaternion.copy(loose)
    this.figure.bone('').position.copy(this.hips.loose)
  }

  pose(dt: number, isStriding: boolean, mood: Mood) {
    const { figure, feet, paws, last, hips } = this
    this.weight = clamp(this.weight + (isStriding ? dt : -dt) / BLEND_SECONDS, 0, 1)
    this.isPosed = this.weight > 0
    if (!this.isPosed) return this.rest()
    if (last.distanceTo(figure.root.position) > LEAP) for (const step of [feet.L, feet.R, paws.L, paws.R]) step.forget()
    last.copy(figure.root.position)
    for (const { bone, stood } of this.bones) stood.copy(bone.quaternion)
    hips.stood.copy(figure.bone('').position)
    this.advance(dt, mood)
    this.bendTrunk(dt, mood)
    this.placeLimbs(mood)
    if (this.weight === 1) return
    for (const { bone, stood } of this.bones) bone.quaternion.slerpQuaternions(stood, blended.copy(bone.quaternion), this.weight)
    figure.bone('').position.lerpVectors(hips.stood, head.copy(figure.bone('').position), this.weight)
  }

  private rest() {
    this.running = this.prone = 0
    this.last.setScalar(Infinity)
  }

  private advance(dt: number, { speed, gallop }: Mood) {
    const { figure: { root }, feet, paws } = this
    this.sprinted = isRunning(speed) ? this.sprinted + dt : 0
    this.running = damp(this.running, isRunning(speed) ? 1 : 0, isRunning(speed) ? 9 : 5, dt)
    this.prone = damp(this.prone, gallop * this.running, 8, dt)
    const rate = speed / lerp(strideAt(speed), Math.max(GALLOP_STRIDE, strideAt(speed) - RUN_STRIDE + GALLOP_STRIDE), this.prone)
    this.phase += rate * dt
    const ground: Ground = { x: root.position.x, y: root.position.y, z: root.position.z, yaw: root.rotation.y, speed }
    const plan = blendPlans(blendPlans(WALK, RUN, this.running), GALLOP, this.prone)
    feet.L.update(ground, this.phase, rate, plan)
    feet.R.update(ground, this.phase, rate, { ...plan, at: lerp(0.5, 0.13, this.prone) })
    for (const side of sides) {
      if (this.prone > 0.01) paws[side].update(ground, this.phase, rate, { ...PAWS, at: PAW_BEATS[side] })
      else paws[side].forget()
    }
  }

  private play(name: ClipName, weight: number, phase = this.phase, isWanted?: (bone: THREE.Object3D) => boolean) {
    if (!this.clips.has(name)) this.clips.set(name, new Clip(this.figure, this.sources[name]))
    this.clips.get(name)!.pose(phase, weight, isWanted)
  }

  private get swing() {
    return Math.sin(this.phase * TAU + 0.6) * this.running * (1 - this.prone)
  }

  private bendTrunk(dt: number, { shape, frenzy, speed }: Mood) {
    const { figure, running, prone, swing, limbs } = this
    const beat = this.phase * TAU
    const stretch = Math.sin(beat + 0.5)
    this.play('walk', 1)
    this.play('idle', (1 - running) * 0.88, 0.1, isArm)
    this.play('run', running * (1 - prone))
    const drop = Math.exp(-this.sprinted * 5) * running
    const lean = lerp(-0.05, 0.52, running) + drop * 0.5 + shape.stoop * 0.5 + frenzy * 0.2
    const hips = figure.bone('')
    figure.tilt(hips, prone * (1.3 + stretch * 0.14))
    figure.tilt(figure.bone('Spine'), lerp(lean * 0.6, 0.08 - stretch * 0.2, prone))
    figure.tilt(figure.bone('Spine1'), lerp(lean * 0.4, 0.05 - stretch * 0.16, prone))
    figure.tilt(figure.bone('Spine2'), swing * 0.34, UP)
    figure.tilt(figure.bone('Spine1'), swing * 0.12 + Math.sin(beat) * 0.08 * prone, AHEAD)
    const longer = (shape.leg - 1) * LEG_LENGTH
    const stature = limbs.headHeight + longer + (shape.neck - 1) * figure.bone('Head').position.length() / shape.neck
    const share = lerp(HEAD_SHARE.walk - Math.min(1, speed / 3) * HEAD_SHARE.haste, HEAD_SHARE.run, running) - drop * 0.07
    this.height = this.weight < 1 && running < 0.01 ? share * stature : damp(this.height, share * stature, 10, dt)
    figure.root.updateMatrixWorld(true)
    const { position, scale } = figure.root
    hips.position.y += lerp(this.height + (position.y - figure.headPosition(head).y) / scale.y, longer - 0.2 + Math.sin(beat - 0.6) * 0.07, prone)
    hips.position.z -= 0.32 * prone
  }

  private placeLimbs({ shape, eye, frenzy }: Mood) {
    const { limbs, feet, paws, running, prone, swing } = this
    limbs.lowerHips(feet)
    limbs.plantFeet(feet, prone)
    for (const side of sides) this.driveArm(side, side === 'L' ? -swing : swing, shape.arm)
    if (prone > 0.01) for (const side of sides) {
      limbs.plantHand(side, paws[side], prone)
      limbs.pointHand(side, 0.35, -0.12, prone)
    }
    limbs.curl(lerp(lerp(0.2, 0.8, running), 0.35, prone))
    limbs.levelHead(eye)
    this.figure.tilt(this.figure.bone('Head'), shape.cock + frenzy * Math.sin(this.phase * 40) * 0.06, AHEAD)
  }

  private driveArm(side: Side, swing: number, length: number) {
    const { limbs, running } = this
    if (running < 0.01) return
    const ahead = 0.5 + swing * 0.5
    limbs.swingArm(side, [lerp(0.2, 0.02, ahead), lerp(-0.42, -0.1, ahead ** 1.4), lerp(-0.34, 0.4, ahead)], length, running)
    limbs.pointHand(side, -0.1, lerp(-0.9, 0.45, ahead), running * 0.9)
  }
}

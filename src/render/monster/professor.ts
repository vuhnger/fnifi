import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import { LECTURER } from '../../../shared/game/rules.ts'
import type { LecturerState } from '../../../shared/game/state.ts'
import type { Cast } from '../characters/character.ts'
import { isStill } from '../characters/motion.ts'
import { type Uniforms, patchSkin } from '../characters/skin.ts'
import type { ClipName } from '../engine/assets.ts'
import { AHEAD, UP } from '../engine/geometry.ts'
import { agedSkin, professorial } from './aged.ts'
import { createLenses, dressProfessor } from './attire.ts'
import { Creature } from './creature.ts'
import { type Curl, curlFingers, measureCurls } from '../characters/fingers.ts'
import type { Shape } from './variants.ts'

type Reach = { right: THREE.Vector3; left: THREE.Vector3 }
type Mood = { jaw: number; lids: number; stoop: number; cock: number; turn: number }

const shape: Shape = {
  face: { eyes: 1.12, jaw: 0, parts: { EyeBlinkTop: [0, 0.006, 0], EyeBlinkBottom: [0, -0.007, 0], InnerEyebrow: [0, 0.006, 0], OuterEyebrow: [0, -0.004, 0], MouthCorner: [-0.002, -0.006, 0] } },
  iris: 0.0036,
  pupil: 0.0008,
  crook: 0,
  rot: 0,
  neck: 1.24,
  arm: 1.1,
  leg: 1,
  finger: 1.3,
  head: 0.99,
  size: 1.09,
  stoop: 0.24,
  cock: 0,
  reversed: false,
  nerves: 0.6,
  stutter: 0,
}

const createReach = (right: [number, number, number], left: [number, number, number]): Reach => ({ right: new THREE.Vector3(...right), left: new THREE.Vector3(...left) })
const hanging = createReach([-0.29, 0.8, 0.1], [0.29, 0.8, 0.06])
const reaches: Partial<Record<LecturerState, Reach>> = {
  write: createReach([-0.2, 1.62, 0.5], [0.12, 0.98, -0.22]),
  stare: createReach([-0.2, 1.62, 0.5], [0.12, 0.98, -0.22]),
  rage: createReach([-0.5, 0.95, 0.24], [0.5, 0.95, 0.24]),
  hunt: createReach([-0.4, 1.16, 0.68], [0.4, 0.95, -0.2]),
  attack: createReach([-0.3, 2.05, 0.1], [0.24, 1.5, 0.62]),
  stunned: createReach([-0.12, 1.55, 0.26], [0.14, 1.5, 0.26]),
}
const STRUCK = createReach([0.06, 1.38, 0.86], [0.3, 1.3, 0.5])
const calm: Mood = { jaw: 0, lids: 0, stoop: 0, cock: 0, turn: 0 }
const moods: Partial<Record<LecturerState, Mood>> = {
  stare: { jaw: 0.02, lids: 0.6, stoop: 0, cock: 0.12, turn: 2.7 },
  rage: { jaw: 1.25, lids: 1, stoop: -0.5, cock: 0.2, turn: 0.6 },
  hunt: { jaw: 0.75, lids: 1, stoop: 0.22, cock: 0.25, turn: 0.5 },
  attack: { jaw: 1.3, lids: 1, stoop: 0.2, cock: 0, turn: 0.5 },
  stunned: { jaw: 0.5, lids: 0, stoop: 0.3, cock: -0.4, turn: 0 },
}
const FOLLOW = 7
const STRUCK_FOLLOW = 28
const POINT = [0, 0, 0]
const CLAW = [0.5, 0.9, 0.6]
const LOOSE = [0.2, 0.35, 0.25]
const LENS_CLEAR = 0.1
const LENS_BLANK = 0.86

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const world = new THREE.Quaternion()

export class Professor extends Creature {
  private readonly lens: THREE.MeshStandardMaterial
  private readonly curls: Curl[]
  private readonly hands = { right: hanging.right.clone(), left: hanging.left.clone() }
  private readonly mood = { ...calm }
  private state: LecturerState = 'write'
  private since = 0
  private writing = 0
  private pointed: THREE.Vector3 | null = null
  private readonly watchedAt = new THREE.Vector3()

  constructor(assets: Cast) {
    super(assets, 'pantemannen', professorial, shape)
    this.root.add(...dressProfessor(this))
    this.lens = createLenses(this.bone('Head'))
    this.curls = [...measureCurls(this, 'R', (finger) => (finger < 3 ? POINT : CLAW)), ...measureCurls(this, 'L', () => LOOSE)]
    this.reshape(shape)
    this.bound()
  }

  protected override patchHead(material: THREE.Material, uniforms: Uniforms) {
    patchSkin(material, uniforms, agedSkin)
  }

  act(state: LecturerState) {
    if (state !== this.state) this.since = 0
    this.state = state
  }

  override watch(at: THREE.Vector3 | null, strength = 1) {
    super.watch(at, strength)
    if (at) this.watchedAt.copy(at)
  }

  glaze(eye: THREE.Vector3) {
    const distance = this.headPosition(target).distanceTo(eye)
    this.lens.opacity = THREE.MathUtils.lerp(LENS_CLEAR, LENS_BLANK, THREE.MathUtils.smoothstep(distance, 1.3, 3.2))
  }

  point(at: THREE.Vector3 | null) {
    this.pointed = at
  }

  override update(dt: number, speed = 0) {
    this.since += dt
    if (this.state === 'write') this.writing += dt
    this.play(this.clip(speed), 0.15)
    const wanted = moods[this.state] ?? calm
    const share = approach(dt, FOLLOW)
    for (const key of ['jaw', 'lids', 'stoop', 'cock', 'turn'] as const) this.mood[key] = THREE.MathUtils.lerp(this.mood[key], wanted[key], share)
    this.shape = { ...shape, stoop: shape.stoop + this.mood.stoop, cock: this.mood.cock, face: { ...shape.face, eyes: shape.face.eyes + this.mood.lids * 0.08, jaw: this.mood.jaw } }
    this.settle(dt)
    super.update(dt, speed)
  }

  private clip(speed: number): ClipName {
    if (this.state === 'stunned') return 'crouch'
    if (isStill(speed)) return 'idle'
    return speed < 3 ? 'walk' : 'run'
  }

  private settle(dt: number) {
    const isStriking = this.state === 'attack' && this.since > LECTURER.windUpSeconds
    const { right, left } = isStriking ? STRUCK : (reaches[this.state] ?? hanging)
    const share = approach(dt, isStriking ? STRUCK_FOLLOW : FOLLOW)
    this.hands.right.lerp(right, share)
    this.hands.left.lerp(left, share)
  }

  protected pose() {
    const { roll, nod } = this.twitch(3)
    this.standLooking()
    const shiver = this.state === 'rage' ? 0.03 : 0.003
    this.root.localToWorld(target.copy(this.hands.right).add(pole.set(roll * shiver, nod * shiver, 0)).add(this.stroke()))
    if (this.pointed) target.copy(this.pointed)
    this.reachArm('R', -1, this.pointed ? -0.25 : -0.7)
    this.root.localToWorld(target.copy(this.hands.left).add(pole.set(nod * shiver, roll * shiver, 0)))
    this.reachArm('L', 1)
    this.straightenWrists()
    curlFingers(this.curls)
  }

  private standLooking() {
    this.tilt(this.bone('Spine'), this.shape.stoop * 0.4)
    this.tilt(this.bone('Spine1'), this.shape.stoop * 0.6)
    this.tilt(this.bone('Neck'), 0.1 - this.shape.stoop * 0.4)
    this.tilt(this.bone('Neck'), this.lookBack() * 0.12, UP)
    this.tilt(this.bone('Head'), this.lookBack() * 0.88, UP)
    this.aimHead(0.7)
    const { roll, nod } = this.twitch()
    this.tilt(this.bone('Head'), nod * 0.6)
    this.tilt(this.bone('Head'), roll * 0.6 + this.shape.cock, AHEAD)
  }

  private lookBack() {
    if (!this.watching) return 0
    this.root.worldToLocal(target.copy(this.watchedAt))
    return THREE.MathUtils.clamp(Math.atan2(target.x, target.z), -this.mood.turn, this.mood.turn)
  }

  private stroke() {
    if (this.state !== 'write') return pole.set(0, 0, 0)
    const time = this.writing
    const line = (time * 0.09) % 0.42
    return pole.set(line - 0.1, Math.sin(time * 9.5) * 0.035 + Math.sin(time * 4.1) * 0.02, 0)
  }

  private reachArm(side: 'L' | 'R', outward: number, lift = -0.7) {
    pole.set(outward * 0.9, lift, -0.5).applyQuaternion(this.root.getWorldQuaternion(world))
    this.bendArm(side, target, pole)
  }
}

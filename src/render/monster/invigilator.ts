import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import { INVIGILATOR } from '../../../shared/game/rules.ts'
import type { InvigilatorState } from '../../../shared/game/state.ts'
import type { ClipName } from '../engine/assets.ts'
import type { Cast } from '../characters/character.ts'
import type { Uniforms } from '../characters/skin.ts'
import { agedBody, patchAgedHead } from './agedSkin.ts'
import { Creature } from './creature.ts'
import { AHEAD, UP } from '../engine/geometry.ts'
import { type Curl, type Side, curlFingers, measureCurls } from './fingers.ts'
import { sewKnitwear } from './knitwear.ts'
import { bendLimb } from '../characters/limb.ts'
import { merged, rod } from '../oddities/pieces/shapes.ts'
import type { Shape } from './variants.ts'

type Point = readonly [number, number, number]
type Bearing = { stoop: number; turn: number; cock: number; nod: number; tip: Point; right: Point; left: Point; isLeftAtHead: boolean; fist: number }

const shape: Shape = {
  face: { eyes: 1.03, jaw: 0.1, parts: { EyeBlinkTop: [0, 0.0012, 0], EyeBlinkBottom: [0, -0.001, 0], InnerEyebrow: [0, 0.006, 0], OuterEyebrow: [0, -0.004, 0], MouthCorner: [-0.004, -0.005, -0.002], Cheek: [0, -0.004, -0.003] } },
  iris: 0.0064,
  pupil: 0,
  crook: 0,
  rot: 0,
  neck: 1.12,
  arm: 1.08,
  leg: 1,
  finger: 1.22,
  head: 1.03,
  size: 0.98,
  stoop: 0.3,
  cock: 0,
  reversed: false,
  nerves: 0.35,
  stutter: 0,
}

const walking: Bearing = { stoop: 0.3, turn: 0.12, cock: 0.12, nod: 0, tip: [-0.05, 0, 1.02], right: [-0.2, 0.86, 0.36], left: [0.27, 0.74, 0.08], isLeftAtHead: false, fist: 0.35 }
const bearings: Record<InvigilatorState, Bearing> = {
  absent: walking,
  roam: walking,
  leave: walking,
  listen: { stoop: 0.24, turn: 0.95, cock: 0.34, nod: 0.05, tip: [-0.2, 0, 0.92], right: [-0.2, 0.92, 0.3], left: [0.115, 0.025, 0.02], isLeftAtHead: true, fist: 0.5 },
  rush: { stoop: 0.55, turn: 0.35, cock: 0.25, nod: -0.35, tip: [-0.1, 0, 1.12], right: [-0.2, 0.85, 0.42], left: [0.24, 1.12, 0.95], isLeftAtHead: false, fist: 0.12 },
  strike: { stoop: 0.42, turn: 0.12, cock: 0.26, nod: -0.1, tip: [-0.3, 0, 0.95], right: [-0.26, 0.9, 0.3], left: [0.085, -0.17, 0.075], isLeftAtHead: true, fist: 0 },
}
const GRAB: Point = [0.05, 1.42, 0.72]
const GRAB_SECONDS = 0.16
const FIST = [1.1, 1.35, 0.8]
const HUSHED = [0.02, 0.04, 0.03]
const CANE_LENGTH = 1.22
const CANE_GRIP = 0.1
const TAP_LENGTH = 0.62
const FOLLOW = 7
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.2), 1.5)
const LIPS = new THREE.Vector3(0, 0.03, 0.11)

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const palm = new THREE.Vector3()
const world = new THREE.Quaternion()
const DOWN = new THREE.Vector3(0, -1, 0)

function createCane() {
  const at = (length: number) => new THREE.Vector3(0, -length, 0)
  const white = 0xb9b6ac
  const geometry = merged([
    rod(0x111111, at(-CANE_GRIP), at(0.1), 0.0135, 0.0125),
    rod(white, at(0.1), at(0.42), 0.0068),
    rod(white, at(0.42), at(0.8), 0.0065),
    rod(0x8e1712, at(0.8), at(CANE_LENGTH - CANE_GRIP - 0.05), 0.0062),
    rod(white, at(CANE_LENGTH - CANE_GRIP - 0.05), at(CANE_LENGTH - CANE_GRIP), 0.0095, 0.012),
  ])
  const cane = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }))
  cane.castShadow = true
  return cane
}

export class Invigilator extends Creature {
  private readonly cane = createCane()
  private readonly curls: Record<Side, Curl[]>
  private readonly hush: Curl[]
  private readonly wrists: { bone: THREE.Object3D; bind: THREE.Quaternion }[]
  private readonly now = { stoop: walking.stoop, turn: 0, cock: 0, nod: 0, fist: walking.fist, tip: new THREE.Vector3(...walking.tip), right: new THREE.Vector3(...walking.right), left: new THREE.Vector3(...walking.left) }
  private state: InvigilatorState = 'listen'
  private since = 0
  private travelled = 0

  constructor(assets: Cast) {
    super(assets, 'student2', agedBody, shape)
    this.root.add(...sewKnitwear(this), this.cane)
    this.wrists = ['L_Hand', 'R_Hand'].map((name) => ({ bone: this.bone(name), bind: this.bone(name).quaternion.clone() }))
    this.curls = { L: measureCurls(this, 'L', () => FIST), R: measureCurls(this, 'R', () => FIST) }
    this.hush = measureCurls(this, 'L', (finger) => (finger === 1 ? HUSHED : FIST))
    this.reshape(shape)
    this.bound()
  }

  private bound() {
    this.root.updateMatrixWorld(true)
    this.root.traverse((part) => {
      if (!(part instanceof THREE.SkinnedMesh)) return
      part.boundingSphere = BOUNDS.clone().applyMatrix4(part.matrixWorld.clone().invert())
      part.frustumCulled = true
    })
  }

  protected override patchHead(material: THREE.Material, uniforms: Uniforms) {
    patchAgedHead(material, uniforms)
  }

  act(state: InvigilatorState) {
    if (state !== this.state) this.since = 0
    this.state = state
  }

  override update(dt: number, speed = 0) {
    this.since += dt
    this.travelled += speed * dt
    this.play(this.clip(speed))
    this.settle(approach(dt, FOLLOW))
    super.update(dt, speed)
  }

  private clip(speed: number): ClipName {
    if (speed < 0.12) return 'idle'
    return speed < 3 ? 'walk' : 'run'
  }

  private get isHushing() {
    return this.state === 'strike' && !this.isGrabbing
  }

  private get isGrabbing() {
    return this.state === 'strike' && this.since > INVIGILATOR.windUp - GRAB_SECONDS
  }

  private settle(share: number) {
    const { now } = this
    const wanted = bearings[this.state]
    for (const key of ['stoop', 'turn', 'cock', 'nod', 'fist'] as const) now[key] = THREE.MathUtils.lerp(now[key], wanted[key], share)
    now.tip.lerp(target.set(...wanted.tip), share)
    now.right.lerp(target.set(...wanted.right), share)
    if (this.isGrabbing) now.left.lerp(target.set(...GRAB), Math.min(1, share * 3))
    else now.left.lerp(this.leftGoal(wanted), Math.min(1, share * 1.6))
  }

  private leftGoal({ left, isLeftAtHead }: Bearing) {
    if (!isLeftAtHead) return target.set(...left)
    const head = this.bone('Head')
    const around = this.state === 'strike' ? LIPS : palm.set(0, 0, 0)
    target.set(...left).add(around).applyQuaternion(this.facing())
    return this.root.worldToLocal(target.add(head.getWorldPosition(palm)))
  }

  private facing() {
    return this.root.getWorldQuaternion(world).multiply(new THREE.Quaternion().setFromAxisAngle(UP, this.now.turn))
  }

  protected pose() {
    const { now } = this
    const sway = this.twitch()
    this.tilt(this.bone('Spine1'), now.stoop)
    this.tilt(this.bone('Neck'), 0.1 - now.stoop * 0.55)
    this.tilt(this.bone('Neck'), now.turn * 0.45, UP)
    this.tilt(this.bone('Head'), now.nod - now.stoop * 0.35 + sway.nod)
    this.tilt(this.bone('Head'), now.turn * 0.55, UP)
    this.tilt(this.bone('Head'), now.cock + sway.roll, AHEAD)
    this.root.updateMatrixWorld(true)
    this.root.localToWorld(target.copy(now.right))
    this.reach('R', -1)
    this.root.localToWorld(target.copy(now.left))
    this.reach('L', 1)
    for (const { bone, bind } of this.wrists) bone.quaternion.copy(bind)
    curlFingers(this.curls.R)
    if (this.isHushing) curlFingers(this.hush)
    else curlFingers(this.curls.L, now.fist)
    this.holdCane()
  }

  private reach(side: Side, outward: number) {
    pole.set(outward * (this.isHushing && side === 'L' ? 0.05 : 0.7), -0.8, this.isHushing && side === 'L' ? 0.1 : -0.5).applyQuaternion(this.root.getWorldQuaternion(world))
    bendLimb(this.bone(`${side}_UpperArm`), this.bone(`${side}_Forearm`), this.bone(`${side}_Hand`), target, pole)
  }

  private holdCane() {
    const phase = (this.travelled / TAP_LENGTH) * Math.PI
    const isSweeping = this.state !== 'listen' && this.state !== 'strike'
    this.bone('R_Hand').updateWorldMatrix(true, true)
    this.bone('R_Finger21').getWorldPosition(palm)
    this.root.worldToLocal(palm)
    target.copy(this.now.tip)
    if (isSweeping) target.x += Math.cos(phase) * 0.34
    if (isSweeping) target.y += Math.abs(Math.sin(phase)) * 0.06
    this.cane.position.copy(palm)
    this.cane.quaternion.setFromUnitVectors(DOWN, target.sub(palm).normalize())
  }
}

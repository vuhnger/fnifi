import * as THREE from 'three'
import { approach, clamp, wrapAngle } from '../../../shared/common/math.ts'
import { TODDLER } from '../../../shared/game/rules.ts'
import type { ToddlerMood } from '../../../shared/game/state.ts'
import { type Cast, Character } from '../characters/character.ts'
import { Face, type Expression } from '../characters/face.ts'
import { SIDES } from '../characters/carve.ts'
import { wearVest } from '../characters/vest.ts'
import { AHEAD, UP } from '../engine/geometry.ts'
import { fattenBody, roundHead } from './toddlerShape.ts'

type Spot = readonly [outward: number, up: number, ahead: number]
type Stance = { hips: number; back: number; lean: number; curl: number; nod: number; turn: number; hands: Spot; feet: Spot; knees: Spot; face: number }
type Name = 'sit' | 'crawl' | 'sleep'

const WORN = new THREE.Color(0.8, 0.76, 0.68)
const BUILD = { Head: 1.86, L_Hand: 1.1, R_Hand: 1.1 }
const SPINE = new Set(['Spine1', 'Spine2', 'Neck', 'Head'])
const LENGTHS = { Spine1: 0.8, Spine2: 0.8, Neck: 0.85, Head: 0.5, Forearm: 0.72, Hand: 0.72, Calf: 0.62, Foot: 0.62 }

const bases: Record<Name, Stance> = {
  sit: { hips: 0.15, back: 0, lean: 0.1, curl: 0.12, nod: 0, turn: 0, hands: [0.2, 0.12, 0.34], feet: [0.26, 0.06, 0.4], knees: [0.7, 1, 0.2], face: 0 },
  crawl: { hips: 0.34, back: -0.16, lean: 1.2, curl: 0.12, nod: -1.05, turn: 0, hands: [0.17, 0.03, 0.34], feet: [0.13, 0.07, -0.42], knees: [0.2, -0.4, 1], face: 0 },
  sleep: { hips: 0.17, back: -0.2, lean: 1.7, curl: 0.12, nod: -0.12, turn: 1.3, hands: [0.3, 0.03, 0.24], feet: [0.2, 0.04, -0.4], knees: [1, -0.1, 0.6], face: 0 },
}

const low: Partial<Record<ToddlerMood, Stance>> = {
  look: { ...bases.crawl, hips: 0.26, nod: -1.15 },
  lift: { ...bases.crawl, hips: 0.26, nod: -1.1 },
  sulk: { ...bases.crawl, nod: -1.2, hands: [0.2, 0.05, 0.36] },
}

const stances: Record<ToddlerMood, Stance> = {
  cover: { ...bases.sit, face: 1, nod: 0.25 },
  peek: { ...bases.sit, face: 0.7, nod: 0.1 },
  look: { ...bases.sit, lean: 0.34, nod: -0.2 },
  lunge: { ...bases.crawl, hands: [0.14, 0.1, 0.52] },
  lift: { ...bases.sit, lean: 0.16 },
  crawl: bases.crawl,
  sulk: { ...bases.sit, lean: -0.05, nod: -0.35, hands: [0.34, 0.3, 0.2] },
  doze: bases.sleep,
  sleep: bases.sleep,
  stir: { ...bases.sleep, nod: -0.95, turn: 0 },
}

const SHUT = { EyeBlinkTop: [0, -0.011, 0.001], EyeBlinkBottom: [0, 0.002, 0] } as const
const CHUBBY = { Cheek: [0.007, -0.004, 0.005], MouthCorner: [-0.002, 0, 0] } as const
const calm: Expression = { parts: CHUBBY, eyes: 1.12, jaw: 0.1 }
const expressions: Partial<Record<ToddlerMood, Expression>> = {
  peek: { parts: { ...CHUBBY, MouthCorner: [0.006, 0.006, -0.002] }, eyes: 1.2, jaw: 0.2 },
  look: { parts: { ...CHUBBY, EyeBlinkTop: [0, 0.004, 0] }, eyes: 1.25, jaw: 0.06 },
  lunge: { parts: { ...CHUBBY, MouthCorner: [0.006, 0.006, -0.002], EyeBlinkTop: [0, 0.004, 0] }, eyes: 1.25, jaw: 0.42 },
  lift: { parts: { ...CHUBBY, EyeBlinkTop: [0, 0.004, 0] }, eyes: 1.25, jaw: 0.3 },
  sulk: { parts: { ...CHUBBY, InnerEyebrow: [0, 0.006, 0], MouthCorner: [0.004, -0.007, 0], EyeBlinkTop: [0, -0.006, 0] }, eyes: 1.05, jaw: 0.6 },
  doze: { parts: { ...CHUBBY, ...SHUT }, eyes: 1, jaw: 0.14 },
  sleep: { parts: { ...CHUBBY, ...SHUT }, eyes: 1, jaw: 0.14 },
  stir: { parts: { ...CHUBBY, EyeBlinkTop: [0, -0.006, 0.001] }, eyes: 1.05, jaw: 0.08 },
}

const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.38, 0.14), 0.74)
const HIDING: ReadonlySet<ToddlerMood> = new Set<ToddlerMood>(['cover', 'peek'])
const EASE = 5
const HEAD_LIMIT = 1.15
const STRIDE = 0.62
const REACH = 0.17
const BREATH = { rate: 1.6, depth: 0.012 }
const TANTRUM = { rate: 11, height: 0.24 }
const PALM = [0.05, -0.04, 0.24] as const

const point = new THREE.Vector3()
const pole = new THREE.Vector3()
const crown = new THREE.Vector3()
const palm = new THREE.Vector3()
const turned = new THREE.Quaternion()

export class ToddlerFigure extends Character {
  private readonly face: Face
  private readonly stance: Stance = structuredClone(bases.sit) as Stance
  private readonly size: number
  private mood: ToddlerMood = 'cover'
  private isLow = false
  private since = 0
  private travelled = 0
  private glance = 0
  private watched: THREE.Vector3 | null = null
  private held: THREE.Vector3 | null = null

  constructor(cast: Cast) {
    super(cast, 'toddler')
    this.root.updateMatrixWorld(true)
    this.root.traverse((mesh) => {
      if (!(mesh instanceof THREE.SkinnedMesh)) return
      mesh.boundingSphere = BOUNDS.clone().applyMatrix4(mesh.matrixWorld.clone().invert())
      mesh.frustumCulled = true
      const material = mesh.material as THREE.MeshStandardMaterial
      if (material.name === 'head') return roundHead(this, mesh)
      wearVest(this, mesh)
      fattenBody(this, mesh)
      material.color.copy(WORN)
    })
    this.face = new Face(this)
    for (const [bone, size] of Object.entries(BUILD)) this.bone(bone).scale.setScalar(size)
    for (const [name, length] of Object.entries(LENGTHS)) for (const bone of SPINE.has(name) ? [name] : SIDES.map((side) => `${side}_${name}`)) this.bone(bone).position.multiplyScalar(length)
    this.play('idle', 0)
    super.update(0)
    this.root.updateMatrixWorld(true)
    this.size = TODDLER.height / new THREE.Box3().setFromObject(this.root, true).max.y
    this.root.scale.setScalar(this.size)
  }

  act(mood: ToddlerMood, isLow: boolean, watched: THREE.Vector3 | null, held: THREE.Vector3 | null) {
    if (mood !== this.mood) this.since = 0
    Object.assign(this, { mood, isLow, watched, held })
  }

  settle() {
    Object.assign(this.stance, structuredClone(this.goal))
  }

  override update(dt: number, speed = 0) {
    this.since += dt
    this.travelled += (speed * dt) / this.size
    this.blend(approach(dt, EASE))
    super.update(dt)
    this.root.updateMatrixWorld(true)
    this.bend()
    this.turnHead(dt)
    this.stretchLimbs()
    this.face.wear(expressions[this.mood] ?? calm)
    this.root.updateMatrixWorld(true)
    if (this.watched && !(this.mood in { doze: 0, sleep: 0 })) this.face.gaze(this.watched)
  }

  private get goal() {
    return (this.isLow && low[this.mood]) || stances[this.mood]
  }

  private blend(share: number) {
    const [now, goal] = [this.stance, this.goal]
    for (const key of ['hips', 'back', 'lean', 'curl', 'nod', 'turn', 'face'] as const) now[key] += (goal[key] - now[key]) * share
    for (const key of ['hands', 'feet', 'knees'] as const) now[key] = now[key].map((value, axis) => value + (goal[key][axis]! - value) * share) as unknown as Spot
  }

  private bend() {
    const { hips, back, lean, curl } = this.stance
    const breath = Math.sin(this.since * BREATH.rate) * BREATH.depth
    this.bone('').position.set(0, hips + (this.mood === 'sleep' || this.mood === 'doze' ? breath : 0), back)
    this.tilt(this.bone(''), lean)
    this.tilt(this.bone('Spine1'), curl + breath * 2)
  }

  private turnHead(dt: number) {
    const { nod, turn } = this.stance
    const { position, rotation } = this.root
    const wanted = this.watched && turn < 0.5 && !HIDING.has(this.mood) ? clamp(wrapAngle(Math.atan2(this.watched.x - position.x, this.watched.z - position.z) - rotation.y), -HEAD_LIMIT, HEAD_LIMIT) : turn
    this.glance += (wanted - this.glance) * approach(dt, EASE)
    this.tilt(this.bone('Neck'), nod * 0.5)
    this.tilt(this.bone('Head'), nod * 0.5 + this.lower())
    this.tilt(this.bone('Head'), this.glance, turn < 0.5 ? UP : AHEAD)
  }

  private lower() {
    if (!this.watched || this.mood === 'cover') return 0
    this.headPosition(crown)
    const away = Math.max(1, Math.hypot(this.watched.x - crown.x, this.watched.z - crown.z))
    return clamp(Math.atan2(crown.y - this.watched.y, away) * 0.7, -0.4, 0.75)
  }

  private stretchLimbs() {
    const { hands, feet, knees, face } = this.stance
    const isCrawling = this.mood === 'crawl' || this.mood === 'lunge'
    this.root.updateMatrixWorld(true)
    this.headPosition(crown)
    this.root.worldToLocal(crown)
    SIDES.forEach((side, index) => {
      const outward = index ? -1 : 1
      const phase = (this.travelled / STRIDE + index / 2) * Math.PI * 2
      const [swing, rise] = isCrawling ? [Math.cos(phase) * REACH, Math.max(0, -Math.sin(phase)) * 0.07] : [0, this.mood === 'sulk' ? Math.max(0, Math.sin(this.since * TANTRUM.rate + index * Math.PI)) * TANTRUM.height : 0]
      this.place(point.set(outward * feet[0], feet[1], feet[2] - swing * 0.6))
      this.bendLeg(side, point, this.aim(outward * knees[0], knees[1], knees[2]))
      const peeking = this.mood === 'peek' && index ? 0.6 : 1
      const cover = face * peeking
      point.set(outward * hands[0], hands[1] + rise, hands[2] + swing)
      if (cover > 0.01) point.lerp(palm.set(outward * PALM[0], crown.y + PALM[1], crown.z + PALM[2]), cover)
      this.place(point)
      if (this.held && (index || this.mood === 'lift')) point.copy(this.held).add(this.aim(outward * 0.09 * this.size, 0, 0))
      this.bendArm(side, point, this.aim(outward, -0.7, -0.3))
    })
  }

  private place(local: THREE.Vector3) {
    return this.root.localToWorld(local)
  }

  private aim(x: number, y: number, z: number) {
    return pole.set(x, y, z).applyQuaternion(this.root.getWorldQuaternion(turned))
  }
}

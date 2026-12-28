import * as THREE from 'three'
import { GUESTS } from '../../../shared/game/rules.ts'
import type { RiserView } from '../../../shared/game/state.ts'
import { CHAIR_HEIGHT, pubSeats } from '../../../shared/map/pubSeats.ts'
import { type Cast, Character } from '../characters/character.ts'
import { Face } from '../characters/face.ts'
import { SEAT_BACK } from '../characters/motion.ts'
import { UP } from '../engine/geometry.ts'
import { ease, getFloorLevel, getTurn } from '../engine/shapes.ts'
import { STARE, dampen } from './guestFigure.ts'
import { guestNames, pickFigure, pickTint } from './guests.ts'

const MOST = 2
const RISE_SECONDS = 1.1
const FOLLOW = 12
const TURN = 9
const HUNCH = 0.16

const { damp, lerp } = THREE.MathUtils
const seated = new THREE.Vector3()
const standing = new THREE.Vector3()
const color = new THREE.Color()

class Riser {
  readonly character: Character
  private readonly cloth: { material: THREE.MeshStandardMaterial; plain: THREE.Color }[]
  private readonly hips = new THREE.Vector3()
  private seat = -1
  private since = 0

  constructor(cast: Cast, name: (typeof guestNames)[number]) {
    this.character = new Character(cast, name)
    this.cloth = this.character.materials.map((material) => ({ material, plain: dampen(material).color.clone() }))
    this.character.play('sit', 0)
    this.character.update(0.4)
    this.character.root.updateMatrixWorld(true)
    this.character.bone('Pelvis').getWorldPosition(this.hips)
    new Face(this.character).wear(STARE)
    this.character.root.visible = false
  }

  get isFree() {
    return !this.character.root.visible
  }

  private begin(seat: number) {
    this.seat = seat
    this.since = 0
    for (const { material, plain } of this.cloth) material.color.copy(plain).multiply(pickTint(seat, color))
    this.character.play('sit', 0)
    this.character.update(0.4)
    this.character.play('idle', RISE_SECONDS)
    this.character.root.rotation.y = pubSeats[seat]!.yaw
  }

  show(dt: number, view: RiserView | undefined) {
    const { root } = this.character
    root.visible = view !== undefined
    if (!view) return void (this.seat = -1)
    if (view.seat !== this.seat) this.begin(view.seat)
    this.since += dt
    const isUp = this.since > RISE_SECONDS
    if (isUp && view.speed > 0) this.character.play(view.speed > GUESTS.drift ? 'hunt' : 'shamble', 0.2)
    if (!isUp || view.speed > 0) this.move(dt, view.speed)
    root.rotation.y += getTurn(root.rotation.y, view.yaw) * (1 - Math.exp(-TURN * dt))
    if (isUp) root.position.set(damp(root.position.x, view.x, FOLLOW, dt), getFloorLevel(view.floor), damp(root.position.z, view.z, FOLLOW, dt))
    else this.standUp()
  }

  private move(dt: number, speed: number) {
    this.character.update(dt, speed)
    const hunch = HUNCH * ease(this.since / RISE_SECONDS)
    this.character.tilt(this.character.bone('Spine1'), hunch)
    this.character.tilt(this.character.bone('Neck'), -hunch)
  }

  private standUp() {
    const { x, y, z, yaw, stand } = pubSeats[this.seat]!
    const share = ease(this.since / RISE_SECONDS)
    seated.set(-this.hips.x, 0, -this.hips.z - SEAT_BACK).applyAxisAngle(UP, yaw)
    seated.x += x
    seated.z += z
    standing.set(stand.x, 0, stand.z)
    this.character.root.position.lerpVectors(seated, standing, share)
    this.character.root.position.y = getFloorLevel(-1) + lerp(y - CHAIR_HEIGHT, 0, share)
  }
}

export class Risen {
  readonly root = new THREE.Group()
  private readonly bodies: Riser[][]
  private readonly worn = new Map<number, Riser>()

  constructor(cast: Cast) {
    this.bodies = guestNames.map((name) => Array.from({ length: MOST }, () => new Riser(cast, name)))
    this.root.add(...this.bodies.flat().map(({ character }) => character.root))
  }

  update(dt: number, risen: readonly RiserView[]) {
    for (const [seat, body] of this.worn) {
      if (risen.some((view) => view.seat === seat)) continue
      body.show(dt, undefined)
      this.worn.delete(seat)
    }
    for (const view of risen) {
      if (!this.worn.has(view.seat)) this.worn.set(view.seat, this.bodies[pickFigure(view.seat)]!.find(({ isFree }) => isFree)!)
      this.worn.get(view.seat)!.show(dt, view)
    }
  }
}

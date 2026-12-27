import * as THREE from 'three'
import { clamp } from '../../../../shared/common/math.ts'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import { type CatCall, catCalls, outcomes } from '../../../../shared/objects/touch.ts'
import { at, ease } from '../../engine/shapes.ts'
import { placement } from '../../map/props/props.ts'
import { Pour } from '../touches/water.ts'
import { NECK, createBody, createFace, createHead, createJaw, createMouth } from './anatomy.ts'
import { Fur } from './fur.ts'

const SEAT = at(0, 0.7, -0.005)
const SPRAY = at(0, 1.3, -0.08)
const VISIBLE = 12
const NEAR = 2.2
const MEOW_SECONDS = 0.85
const SOAK_SECONDS = 1.6
const DRY_SECONDS = 150
const TURN_RATE = 3.2
const NECK_LIMITS = { yaw: 2.3, down: 0.5, up: 0.95 }
const SHAKE = { from: 1.1, speed: 46, reach: 0.22 }

export class Cat {
  readonly root = new THREE.Group()
  private readonly fur = new Fur()
  private readonly head = new THREE.Group()
  private readonly jaw = new THREE.Group()
  private readonly mouth: THREE.Mesh
  private readonly tap = new Pour(SPRAY, SEAT.y + 0.002)
  private readonly gaze = new THREE.Vector3()
  private calls: readonly number[] = []
  private age = 0
  private washLeft = 0
  private wetness = 0
  private yaw = 0
  private pitch = 0

  constructor() {
    const body = new THREE.Group()
    body.position.copy(SEAT)
    this.head.position.set(...NECK)
    this.head.rotation.order = 'YXZ'
    this.jaw.position.set(0, -0.001, 0.034)
    this.jaw.add(this.fur.cover(createJaw()))
    const moist = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08 })
    this.mouth = new THREE.Mesh(createMouth(), moist)
    this.mouth.position.set(0, 0, 0.0505)
    this.head.add(this.fur.cover(createHead()), new THREE.Mesh(createFace(), moist), this.mouth, this.jaw)
    body.add(this.fur.cover(createBody()), this.head)
    this.root.add(body, this.tap.root)
    this.root.applyMatrix4(placement(props.find(({ model }) => model === 'potSink')!))
    this.root.updateMatrixWorld(true)
  }

  wash(call: Exclude<CatCall, 'callingCat'>) {
    this.call(call)
    this.washLeft = outcomes[call].seconds
    this.tap.start('clearWater', new THREE.Matrix4(), this.washLeft - SHAKE.from)
  }

  call(call: CatCall) {
    this.calls = catCalls[call]
    this.age = 0
  }

  clear() {
    this.calls = []
    this.washLeft = this.wetness = this.yaw = this.pitch = 0
    this.tap.clear()
  }

  update(dt: number, eye: THREE.Vector3) {
    this.age += dt
    this.washLeft = Math.max(0, this.washLeft - dt)
    this.wetness = clamp(this.wetness + (this.tap.isRunning ? dt / SOAK_SECONDS : -dt / DRY_SECONDS), 0, 1)
    this.tap.update(dt)
    const away = this.root.position.distanceTo(eye)
    this.root.visible = away < VISIBLE
    if (!this.root.visible) return
    this.fur.isNear = away < NEAR
    this.fur.wetness = ease(this.wetness)
    this.watch(dt, eye)
    this.move()
  }

  private watch(dt: number, eye: THREE.Vector3) {
    const { x, y, z } = this.root.worldToLocal(this.gaze.copy(eye)).sub(SEAT).sub(this.head.position)
    const share = 1 - Math.exp(-dt * TURN_RATE)
    this.yaw += (clamp(Math.atan2(x, z), -NECK_LIMITS.yaw, NECK_LIMITS.yaw) - this.yaw) * share
    this.pitch += (clamp(Math.atan2(y, Math.hypot(x, z)), -NECK_LIMITS.down, NECK_LIMITS.up) - this.pitch) * share
  }

  private move() {
    const open = Math.max(0, ...this.calls.map((start) => Math.sin(clamp((this.age - start) / MEOW_SECONDS, 0, 1) * Math.PI)))
    const shake = this.washLeft > 0 && this.washLeft < SHAKE.from ? Math.sin(this.washLeft * SHAKE.speed) * SHAKE.reach * Math.sin((this.washLeft / SHAKE.from) * Math.PI) : 0
    const cower = this.tap.isRunning ? 0.018 : 0
    this.jaw.rotation.x = open * 0.5
    this.mouth.scale.y = 0.003 + open * 0.0105
    this.head.position.y = NECK[1] - cower
    this.head.rotation.set(-this.pitch * 0.85 - open * 0.12, this.yaw, shake)
  }
}

import * as THREE from 'three'
import { pick } from '../../../shared/common/rng.ts'
import { CEILING_HEIGHT, type Floor, FLOOR_HEIGHT, heightAt } from '../../../shared/map/building.ts'
import { props } from '../../../shared/map/furniture/furniture.ts'
import { bearing, distance, TAU } from '../../../shared/common/math.ts'
import { type ItemKind, OPERATION_SECONDS, SCARE } from '../../../shared/game/rules.ts'
import type { GameEvent } from '../../../shared/game/state.ts'
import type { Assets } from '../engine/assets.ts'
import type { Building } from '../map/building.ts'
import { type DeathName, deathOf } from './deaths/deaths.ts'
import { DeathStage, type ReachFrom } from './deaths/deathStage.ts'
import { blastLight, playBlast } from './deaths/blast.ts'
import { hushingLight, playHushing } from './deaths/hushing.ts'
import { OperatingRoom } from './deaths/operatingRoom.ts'
import { createOperations, type OperationName } from './deaths/operations.ts'
import { Invigilator } from './invigilator.ts'
import type { Prototypes } from '../objects/items.ts'
import { Pantemannen } from './pantemannen.ts'
import { PRINT_COLOR } from '../objects/printedBottle.ts'
import { Surgeon } from './surgeon.ts'
import { type Variant, variants } from './variants.ts'

type Scare = Extract<GameEvent, { type: 'scare' }>
type Effect = { left: number; run: (dt: number, left: number) => boolean | void; end: () => void }

export const FACE_SECONDS = 3.2
const FACE_LIGHT_REACH = 2.4
const SHUSHING_ROOM = 1
const BLAST_ROOM = 1.5
const ESCAPE = 1.2
const FLIGHT_SPEED = 3.6
const GLASS_COLOR = 0x3d6b45
const spin = new THREE.Vector3()
const toward = new THREE.Vector3()
const randomVariant = () => pick(Math.random, variants)

export class Scares {
  readonly root = new THREE.Group()
  shake = 0
  private readonly ghost: Pantemannen
  private readonly surgeon: Surgeon
  private readonly invigilator: Invigilator
  private readonly operations: ReturnType<typeof createOperations>
  private readonly glow = new THREE.PointLight(0xa9d4e8, 0, 7, 1.6)
  private readonly faceLight = new THREE.PointLight(0xffe9cf, 0, FACE_LIGHT_REACH, 1.2)
  private readonly darkness = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0, -0.1), new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide }))
  private readonly others: Pantemannen[]
  private readonly screens: THREE.Mesh[]
  private readonly shards: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly prototypes: Prototypes
  private readonly building: Building
  private effects: Effect[] = []
  private facing = 0

  constructor(assets: Assets, prototypes: Prototypes, building: Building) {
    this.prototypes = prototypes
    this.building = building
    this.ghost = new Pantemannen(assets, 'gape')
    this.others = [1, 2].map(() => new Pantemannen(assets, 'grin'))
    this.surgeon = new Surgeon(assets)
    const operatingRoom = new OperatingRoom()
    this.operations = createOperations(assets, operatingRoom)
    this.invigilator = new Invigilator(assets)
    this.darkness.visible = false
    this.banish()
    const screen = new THREE.PlaneGeometry(0.53, 0.315)
    const lit = new THREE.MeshBasicMaterial({ color: 0xcfe6ee, side: THREE.DoubleSide })
    this.screens = Array.from({ length: 6 }, () => new THREE.Mesh(screen, lit))
    for (const mesh of this.screens) mesh.visible = false
    this.shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.022), new THREE.MeshStandardMaterial({ color: GLASS_COLOR, roughness: 0.1, transparent: true, opacity: 0.8 }), 26)
    this.shards.visible = false
    this.shards.frustumCulled = false
    this.root.add(this.ghost.root, ...this.others.map(({ root }) => root), this.darkness, this.surgeon.root, this.invigilator.root, operatingRoom.root, ...Object.values(this.operations).map(({ root }) => root), this.glow, this.faceLight, this.shards, ...this.screens)
  }

  get busy() {
    return this.facing > 0
  }

  private add(seconds: number, run: Effect['run'], end: () => void = () => {}) {
    this.effects.push({ left: seconds, run, end })
  }

  private summon(variant: Variant, floor: Floor, x: number, z: number, yaw: number) {
    this.ghost.become(variant)
    this.ghost.crawl(0)
    this.ghost.root.visible = true
    this.ghost.root.position.set(x, heightAt(floor, x, z), z)
    this.ghost.root.rotation.set(0, yaw, 0)
  }

  private readonly banish = () => {
    for (const operation of Object.values(this.operations)) operation.hide()
    for (const { root } of [this.ghost, this.surgeon, this.invigilator, ...this.others]) root.visible = false
  }

  private readonly vanish = () => {
    this.disturbAround(this.ghost.root.position, 0.9)
    this.banish()
  }

  private disturbAround({ x, y, z }: THREE.Vector3, seconds: number) {
    this.building.lamps.disturb(Math.floor((y + 0.1) / FLOOR_HEIGHT), x, z, seconds)
  }

  private distanceTo(eye: THREE.Vector3) {
    return distance(this.ghost.root.position, eye)
  }

  distanceAhead(camera: THREE.Camera) {
    return Math.min(...[this.ghost, this.surgeon, this.invigilator].map((figure) => figure.distanceAhead(camera)))
  }

  play(scare: Scare, camera: THREE.Camera) {
    if (this.busy) return
    const { kind, floor, x, z, ref } = scare
    const eye = camera.position
    if (kind === 'phantom' || kind === 'window') this.stand(scare, eye, kind === 'window' ? 3 : 1.9)
    else if (kind === 'behind') this.wait(scare, camera)
    else if (kind === 'ceiling') this.cling(scare, camera)
    else if (kind === 'rush') this.rush(scare, eye)
    else if (kind === 'monitors') this.wake(ref)
    else if (kind === 'roll') this.bowl(floor, x, z, eye)
    else if (kind === 'flicker') this.building.lamps.disturb(floor, x, z, 2.4)
    else if (kind === 'uproar') this.disturbAround(eye, 4.5)
  }

  private stand({ floor, x, z, yaw }: Scare, eye: THREE.Vector3, seconds: number) {
    this.summon(randomVariant(), floor, x, z, yaw)
    this.ghost.play('idle', 0)
    this.ghost.glint(0.9)
    this.add(seconds, (dt) => {
      this.ghost.watch(eye)
      this.ghost.update(dt)
    }, this.vanish)
  }

  private wait({ floor, x, z, yaw }: Scare, camera: THREE.Camera) {
    this.summon(randomVariant(), floor, x, z, yaw)
    this.ghost.play('idle', 0)
    this.ghost.glint(0.6)
    let seen = 0
    this.add(14, (dt) => {
      const gap = this.distanceTo(camera.position)
      this.ghost.watch(camera.position)
      this.ghost.update(dt)
      if (this.ghost.isInView(camera)) seen += dt
      return seen > 0.45 || gap < 0.9 || gap > 9
    }, this.vanish)
  }

  private cling({ floor, x, z, yaw }: Scare, camera: THREE.Camera) {
    this.summon(randomVariant(), floor, x, z, yaw)
    this.ghost.play('idle', 0)
    this.ghost.glint(0.9)
    this.ghost.crawl(1, CEILING_HEIGHT)
    let seen = 0
    let travelled = 0
    this.add(14, (dt) => {
      if (this.ghost.isInView(camera)) seen += dt
      const isFleeing = seen > 0.8 || this.distanceTo(camera.position) < 3.5
      const speed = isFleeing ? FLIGHT_SPEED : 0
      travelled += speed * dt
      this.ghost.root.position.set(x - Math.sin(yaw) * travelled, heightAt(floor, x, z), z - Math.cos(yaw) * travelled)
      this.ghost.watch(camera.position)
      this.ghost.update(dt, -speed)
      return travelled >= SCARE.flight
    }, this.vanish)
  }

  private rush({ floor, x, z, yaw }: Scare, eye: THREE.Vector3) {
    this.summon('gape', floor, x, z, yaw)
    this.ghost.play('run', 0)
    this.ghost.mouth = 1
    this.ghost.glint(1)
    this.building.lamps.disturb(floor, x, z, 2)
    this.add(3, (dt) => {
      const { root } = this.ghost
      toward.copy(eye).sub(root.position).setY(0)
      root.rotation.y = Math.atan2(toward.x, toward.z)
      root.position.addScaledVector(toward.normalize(), dt * 9)
      this.ghost.watch(eye)
      this.ghost.update(dt, 9)
      return this.distanceTo(eye) < ESCAPE
    }, this.banish)
  }

  private wake(ref: number) {
    const first = props.find((prop) => prop.id === ref)
    if (!first) return
    const nearby = props
      .filter((prop) => prop.model === first.model && prop.floor === first.floor)
      .sort((a, b) => distance(a, first) - distance(b, first))
    this.screens.forEach((mesh, index) => {
      const prop = nearby[index]
      if (!prop || distance(prop, first) > 6) return
      mesh.visible = true
      mesh.position.set(0, 0.292, -0.026).applyAxisAngle(THREE.Object3D.DEFAULT_UP, prop.yaw)
      mesh.position.add(spin.set(prop.x, prop.floor * FLOOR_HEIGHT + prop.y, prop.z))
      mesh.rotation.y = prop.yaw + Math.PI
    })
    this.glow.position.set(first.x - Math.sin(first.yaw), first.floor * FLOOR_HEIGHT + 1.3, first.z - Math.cos(first.yaw))
    this.add(4.5, (_, left) => {
      this.glow.intensity = left > 4.2 && left % 0.1 > 0.05 ? 0 : 7
    }, () => {
      this.glow.intensity = 0
      for (const mesh of this.screens) mesh.visible = false
    })
  }

  private bowl(floor: Floor, x: number, z: number, eye: THREE.Vector3) {
    const bottle = this.prototypes.create('bottle')
    const heading = bearing({ x, z }, eye)
    const pivot = new THREE.Group()
    pivot.add(bottle)
    pivot.rotation.order = 'YXZ'
    bottle.rotation.z = Math.PI / 2
    this.root.add(pivot)
    let gone = 0
    this.add(9, (dt, left) => {
      const speed = Math.max(0, left - 5.8) * 0.55
      gone += speed * dt
      pivot.position.set(x + Math.sin(heading) * gone, floor * FLOOR_HEIGHT + 0.036, z + Math.cos(heading) * gone)
      pivot.rotation.set(gone / 0.034, heading, 0)
    }, () => this.root.remove(pivot))
  }

  throw({ x, y, z, toX, toZ, floor, seconds, kind }: Extract<GameEvent, { type: 'throw' }>) {
    const bottle = this.prototypes.create(kind)
    const pivot = new THREE.Group()
    pivot.add(bottle)
    bottle.position.y = -0.11
    this.root.add(pivot)
    const total = Math.max(0.05, seconds)
    this.add(total, (dt, left) => {
      const share = 1 - Math.max(0, left) / total
      const from = floor * FLOOR_HEIGHT + y
      pivot.position.set(x + (toX - x) * share, from * (1 - share) + floor * FLOOR_HEIGHT * share + Math.sin(share * Math.PI) * total * 0.7, z + (toZ - z) * share)
      pivot.rotation.x += dt * 13
    }, () => this.root.remove(pivot))
  }

  smash({ kind, floor, x, z }: Pick<Extract<GameEvent, { type: 'smash' }>, 'kind' | 'floor' | 'x' | 'z'>) {
    this.shards.material.color.set(kind === 'printed' ? PRINT_COLOR : GLASS_COLOR)
    const matrix = new THREE.Matrix4()
    const pieces = Array.from({ length: this.shards.count }, () => {
      const angle = Math.random() * TAU
      const push = 0.6 + Math.random() * 2.4
      return { x: Math.sin(angle) * push, z: Math.cos(angle) * push, y: 1 + Math.random() * 2.4 }
    })
    this.shards.visible = true
    let time = 0
    this.add(8, (dt) => {
      time += dt
      if (time > 1.2) return
      pieces.forEach((piece, index) => {
        const flight = Math.min(time, piece.y / 4.9)
        matrix.makeRotationY(index + flight * 9)
        matrix.setPosition(x + piece.x * flight, heightAt(floor, x, z) + 0.012 + Math.max(0, piece.y * flight - 4.9 * flight * flight), z + piece.z * flight)
        this.shards.setMatrixAt(index, matrix)
      })
      this.shards.instanceMatrix.needsUpdate = true
    }, () => (this.shards.visible = false))
  }

  feed(kind: ItemKind, mouth: THREE.Vector3, from: THREE.Vector3) {
    const bottle = this.prototypes.create(kind)
    this.root.add(bottle)
    const start = from.clone().add(new THREE.Vector3(0, -0.35, 0))
    this.add(0.42, (_, left) => {
      bottle.position.lerpVectors(start, mouth, 1 - Math.max(0, left) / 0.42)
      bottle.rotation.x = 1.3
    }, () => this.root.remove(bottle))
  }

  private begin(seconds: number) {
    this.clear()
    this.facing = seconds
  }

  private readonly finish = () => {
    this.facing = 0
    this.shake = 0
    this.faceLight.intensity = 0
    this.faceLight.distance = FACE_LIGHT_REACH
    this.darkness.visible = false
    this.banish()
  }

  attack(camera: THREE.PerspectiveCamera, name: DeathName, reachFrom: ReachFrom, isCalm: boolean) {
    this.begin(FACE_SECONDS)
    const death = deathOf(name)
    const cast = name === 'crowd' ? [this.ghost, ...this.others] : [this.ghost]
    for (const figure of cast) {
      figure.become(death.variant)
      figure.play('idle', 0)
      figure.glint(0.7)
    }
    const stage = new DeathStage(camera, cast, this.faceLight, death.room, reachFrom, isCalm)
    this.add(FACE_SECONDS, (dt, left) => {
      stage.time = FACE_SECONDS - left
      stage.dt = dt
      this.facing = left
      death.play(stage)
      const level = death.light?.(stage.time) ?? 1
      this.faceLight.intensity *= level
      this.dim(camera, level === 0 && !isCalm)
    }, this.finish)
  }

  operate(camera: THREE.PerspectiveCamera, name: OperationName, reachFrom: ReachFrom, isCalm: boolean) {
    this.begin(OPERATION_SECONDS)
    this.surgeon.glint(0.7)
    this.surgeon.unmask(0)
    const operation = this.operations[name]
    const stage = new DeathStage(camera, [], this.faceLight, operation.room, reachFrom, isCalm)
    this.add(OPERATION_SECONDS, (dt, left) => {
      stage.time = OPERATION_SECONDS - left
      stage.dt = dt
      this.facing = left
      operation.play(stage, this.surgeon, camera)
      this.dim(camera, operation.light(stage.time) === 0)
    }, this.finish)
  }

  shush(camera: THREE.PerspectiveCamera, reachFrom: ReachFrom, isCalm: boolean) {
    this.perform(camera, new DeathStage(camera, [], this.faceLight, SHUSHING_ROOM, reachFrom, isCalm), (stage) => playHushing(stage, this.invigilator), hushingLight)
  }

  blast(camera: THREE.PerspectiveCamera, reachFrom: ReachFrom, isCalm: boolean) {
    this.perform(camera, new DeathStage(camera, [], this.faceLight, BLAST_ROOM, reachFrom, isCalm), playBlast, blastLight)
  }

  private perform(camera: THREE.PerspectiveCamera, stage: DeathStage, play: (stage: DeathStage) => void, lightAt: (time: number) => number) {
    this.begin(FACE_SECONDS)
    this.add(FACE_SECONDS, (dt, left) => {
      stage.time = FACE_SECONDS - left
      stage.dt = dt
      this.facing = left
      play(stage)
      this.dim(camera, lightAt(stage.time) === 0)
    }, this.finish)
  }

  private dim(camera: THREE.Camera, isDark: boolean) {
    this.darkness.visible = isDark
    this.darkness.position.copy(camera.position)
    this.darkness.quaternion.copy(camera.quaternion)
  }

  clear() {
    for (const effect of this.effects) effect.end()
    this.effects = []
  }

  update(dt: number) {
    const running = this.effects
    this.effects = []
    for (const effect of running) {
      effect.left -= dt
      const isDone = effect.run(dt, effect.left)
      if (isDone || effect.left <= 0) effect.end()
      else this.effects.push(effect)
    }
  }
}

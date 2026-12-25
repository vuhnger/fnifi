import * as THREE from 'three'
import { type ItemKind, OPERATION_SECONDS } from '../../../shared/game/rules.ts'
import type { Breed } from '../../../shared/monster/forms.ts'
import type { Assets } from '../engine/assets.ts'
import { Effects } from '../engine/effects.ts'
import type { Building } from '../map/building.ts'
import type { Prototypes } from '../objects/items.ts'
import { LooseBottles, type Smash, type Throw } from '../objects/looseBottles.ts'
import { type DeathName, deathOf } from './deaths/deaths.ts'
import { DeathStage, type ReachFrom } from './deaths/deathStage.ts'
import { blastLight, playBlast } from './deaths/blast.ts'
import { Devouring, devouringLight } from './deaths/devouring.ts'
import { DEVOUR_SECONDS } from './deaths/devouringTimes.ts'
import { hushingLight, playHushing } from './deaths/hushing.ts'
import { OperatingRoom } from './deaths/operatingRoom.ts'
import { createOperations, type OperationName } from './deaths/operations.ts'
import { Invigilator } from './invigilator.ts'
import { Pantemannen } from './pantemannen.ts'
import { type Scare, Sights } from './sights.ts'
import { Surgeon } from './surgeon.ts'

export const FACE_SECONDS = 3.2
const FACE_LIGHT_REACH = 2.4
const SHUSHING_ROOM = 1
const BLAST_ROOM = 1.5

export class Scares {
  readonly root = new THREE.Group()
  shake = 0
  private readonly effects = new Effects()
  private readonly ghost: Pantemannen
  private readonly surgeon: Surgeon
  private readonly invigilator: Invigilator
  private readonly operations: ReturnType<typeof createOperations>
  private readonly devouring: Devouring
  private readonly faceLight = new THREE.PointLight(0xffe9cf, 0, FACE_LIGHT_REACH, 1.2)
  private readonly darkness = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0, -0.1), new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide }))
  private readonly others: Pantemannen[]
  private readonly sights: Sights
  private readonly bottles: LooseBottles
  private facing = 0

  constructor(assets: Assets, prototypes: Prototypes, building: Building) {
    this.ghost = new Pantemannen(assets, 'gape')
    this.others = [1, 2].map(() => new Pantemannen(assets, 'grin'))
    this.surgeon = new Surgeon(assets)
    const operatingRoom = new OperatingRoom()
    this.operations = createOperations(assets, operatingRoom)
    this.devouring = new Devouring(assets)
    this.invigilator = new Invigilator(assets)
    this.sights = new Sights(this.ghost, building, this.effects)
    this.bottles = new LooseBottles(this.root, prototypes, this.effects)
    this.darkness.visible = false
    this.banish()
    this.root.add(this.ghost.root, ...this.others.map(({ root }) => root), this.darkness, this.surgeon.root, this.invigilator.root, operatingRoom.root, this.devouring.root, ...Object.values(this.operations).map(({ root }) => root), this.sights.glow, this.faceLight, this.bottles.shards, ...this.sights.screens)
  }

  get busy() {
    return this.facing > 0
  }

  private banish() {
    for (const scene of [this.devouring, ...Object.values(this.operations)]) scene.hide()
    for (const { root } of [this.ghost, this.surgeon, this.invigilator, ...this.others]) root.visible = false
  }

  distanceAhead(camera: THREE.Camera) {
    return Math.min(...[this.ghost, this.surgeon, this.invigilator].map((figure) => figure.distanceAhead(camera)))
  }

  play(scare: Scare, camera: THREE.Camera) {
    if (this.busy) return
    if (scare.kind === 'roll') this.bottles.roll(scare.floor, scare.x, scare.z, camera.position)
    else this.sights.play(scare, camera)
  }

  throw(event: Throw) {
    this.bottles.throw(event)
  }

  smash(event: Smash) {
    this.bottles.smash(event)
  }

  feed(kind: ItemKind, mouth: THREE.Vector3, from: THREE.Vector3) {
    this.bottles.feed(kind, mouth, from)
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
    const death = deathOf(name)
    const cast = name === 'crowd' ? [this.ghost, ...this.others] : [this.ghost]
    const lightAt = (time: number) => death.light?.(time) ?? 1
    for (const figure of cast) {
      figure.become(death.variant)
      figure.play('idle', 0)
      figure.glint(0.7)
    }
    this.perform(camera, new DeathStage(camera, cast, this.faceLight, death.room, reachFrom, isCalm), (stage) => {
      death.play(stage)
      this.faceLight.intensity *= lightAt(stage.time)
    }, (time) => (isCalm ? 1 : lightAt(time)))
  }

  operate(camera: THREE.PerspectiveCamera, name: OperationName, reachFrom: ReachFrom, isCalm: boolean) {
    const operation = this.operations[name]
    this.surgeon.glint(0.7)
    this.surgeon.unmask(0)
    this.perform(camera, new DeathStage(camera, [], this.faceLight, operation.room, reachFrom, isCalm), (stage) => operation.play(stage, this.surgeon, camera), operation.light, OPERATION_SECONDS)
  }

  devour(camera: THREE.PerspectiveCamera, breed: Breed, reachFrom: ReachFrom, isCalm: boolean) {
    const stage = new DeathStage(camera, [], this.faceLight, this.devouring.room, reachFrom, isCalm)
    this.perform(camera, stage, () => this.devouring.play(stage, camera), devouringLight, DEVOUR_SECONDS)
    this.devouring.begin(stage, breed)
  }

  shush(camera: THREE.PerspectiveCamera, reachFrom: ReachFrom, isCalm: boolean) {
    this.perform(camera, new DeathStage(camera, [], this.faceLight, SHUSHING_ROOM, reachFrom, isCalm), (stage) => playHushing(stage, this.invigilator), hushingLight)
  }

  blast(camera: THREE.PerspectiveCamera, reachFrom: ReachFrom, isCalm: boolean) {
    this.perform(camera, new DeathStage(camera, [], this.faceLight, BLAST_ROOM, reachFrom, isCalm), playBlast, blastLight)
  }

  private perform(camera: THREE.PerspectiveCamera, stage: DeathStage, play: (stage: DeathStage) => void, lightAt: (time: number) => number, seconds = FACE_SECONDS) {
    this.clear()
    this.facing = seconds
    this.effects.add(seconds, (dt, left) => {
      stage.time = seconds - left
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
    this.effects.clear()
  }

  update(dt: number) {
    this.effects.update(dt)
  }
}

import * as THREE from 'three'
import { Accents } from './engine/accents.ts'
import type { Assets } from './engine/assets.ts'
import { Actors } from './player/actors.ts'
import { Echoes } from './oddities/echoes/echoes.ts'
import { Building } from './map/building.ts'
import { Breath } from './player/breath.ts'
import { GlowTrail } from './player/glowTrail.ts'
import { Items, Prototypes } from './objects/items.ts'
import type { Footfall } from './characters/motion.ts'
import { OddityField } from './oddities/oddities.ts'
import { Phantom } from './monster/phantom.ts'
import { Girl } from './oddities/girl.ts'
import { MournerField } from './oddities/mourners.ts'
import { type Build, Pacer, type QualityChoice, type QualityName, getBuild, chooseQuality, lowerQuality, qualities, sameBuild } from './engine/quality.ts'
import { Footage } from './objectives/footage.ts'
import { Lecturer } from './objectives/lecturer.ts'
import { LectureScreen } from './objectives/lectureScreen.ts'
import { PubScene } from './objectives/pubScene.ts'
import { ReplicaScene } from './map/replica/replicaScene.ts'
import { Scares } from './monster/scares.ts'
import { Sites } from './map/sites.ts'
import { PondDepths } from './map/pond/pond.ts'
import { Space } from './map/space/space.ts'
import { Stage } from './engine/stage.ts'
import { Laptops } from './objects/laptops.ts'
import { Exam } from './objectives/exam.ts'
import { Load } from './objects/load.ts'
import { MishapField } from './oddities/mishaps/mishaps.ts'
import { TouchField } from './objects/touches/touches.ts'
import { Traps } from './objects/traps.ts'

export type GraphicsChoice = { quality: QualityChoice; frames: number }

type Sight = 'plain' | 'film' | 'trance'

const PRIMING_SCALE = 0.1
const REHEARSAL_FRAMES = 2

export class View {
  readonly canvas = document.createElement('canvas')
  name: QualityName
  readonly stage: Stage
  readonly building: Building
  readonly items: Items
  readonly sites = new Sites()
  readonly space = new Space()
  readonly pond: PondDepths
  readonly replica: ReplicaScene
  readonly scares: Scares
  readonly oddities: OddityField
  readonly traps = new Traps()
  readonly laptops = new Laptops()
  readonly load = new Load()
  readonly exam = new Exam()
  readonly touches = new TouchField()
  readonly mishaps = new MishapField()
  readonly trail = new GlowTrail()
  readonly breath = new Breath()
  readonly footage = new Footage()
  readonly lectureScreen = new LectureScreen()
  readonly lecturer: Lecturer
  readonly pub: PubScene
  readonly mourners: MournerField
  readonly girl: Girl
  readonly echoes: Echoes
  readonly phantom: Phantom
  pacer: Pacer
  framesPerSecond = 0
  private choice: GraphicsChoice
  actors: Actors
  private readonly host: HTMLElement
  private readonly assets: Assets
  private readonly frameCap: number
  private readonly prototypes = new Prototypes()
  private readonly onStep: (footfall: Footfall) => void
  private readonly prepared: Promise<void>
  private build: Build
  private seats = 0
  private warmth: Promise<void> | null = null
  private rehearsal: (() => void) | null = null
  private accents: Accents

  constructor(host: HTMLElement, assets: Assets, { quality: picked, frames }: GraphicsChoice, frameCap: number, onStep: (footfall: Footfall) => void) {
    this.host = host
    host.replaceChildren(this.canvas)
    this.assets = assets
    this.frameCap = frameCap
    this.choice = { quality: picked, frames }
    this.pacer = this.createPacer()
    this.name = chooseQuality(picked)
    this.onStep = onStep
    this.stage = new Stage(this.canvas, assets, this.name)
    const { quality, scene } = this.stage
    this.build = getBuild(quality)
    this.building = new Building(assets, quality, this.stage.torch)
    this.pond = new PondDepths(assets, this.building.materials, quality.look)
    this.replica = new ReplicaScene(assets)
    this.items = new Items(this.prototypes, quality.view)
    this.scares = new Scares(assets, this.prototypes, this.building)
    this.oddities = new OddityField(assets, this.building.root)
    this.lecturer = new Lecturer(assets)
    this.pub = new PubScene(assets)
    this.mourners = new MournerField(assets)
    this.girl = new Girl(assets)
    this.echoes = new Echoes(assets)
    this.phantom = new Phantom(assets)
    this.prepared = this.oddities.prepare(this.stage.renderer)
    this.actors = new Actors(assets, this.prototypes, 0, onStep)
    scene.add(this.building.root, this.items.root, this.sites.root, this.scares.root, this.oddities.root, this.lectureScreen.root, this.lecturer.root, this.pub.root, this.mourners.root, this.girl.mesh, this.echoes.root, this.phantom.body.root, this.traps.root, this.laptops.root, this.load.root, this.exam.root, this.touches.root, this.mishaps.root, this.trail.mesh, this.breath.root, this.space.root, this.pond.root, this.pond.hatch, this.replica.root, this.actors.root)
    this.accents = this.shareLights()
    addEventListener('resize', () => this.stage.resize())
  }

  tint(sight: Sight) {
    this.host.dataset.sight = sight
  }

  seat(seats: number) {
    if (seats === this.seats) return
    this.seats = seats
    this.warmth = null
    this.stage.scene.remove(this.actors.root)
    this.actors = new Actors(this.assets, this.prototypes, seats, this.onStep)
    this.stage.scene.add(this.actors.root)
    this.stage.scene.remove(this.accents.root)
    this.accents = this.shareLights()
  }

  private shareLights() {
    const accents = new Accents([this.building.landmarks.root, this.scares.root, this.oddities.root, this.lectureScreen.root, this.actors.root], this.seats > 0 ? 2 : 1)
    this.stage.scene.add(accents.root)
    return accents
  }

  warm() {
    return (this.warmth ??= this.prime())
  }

  private async prime() {
    await this.prepared
    await this.compile()
    this.stage.sampleShaders()
    this.stage.rescale(PRIMING_SCALE)
    this.stage.torch.shadow.needsUpdate = true
    this.building.lamps.refreshShadows()
    this.reveal(() => this.stage.render(0))
    this.stage.rescale(this.pacer.scale)
  }

  private createPacer() {
    const { quality, frames } = this.choice
    return new Pacer(Math.max(this.frameCap, 1 / frames), quality !== 'auto')
  }

  choose({ quality, frames }: GraphicsChoice) {
    if (quality === this.choice.quality && frames === this.choice.frames) return
    this.choice = { quality, frames }
    this.pacer = this.createPacer()
    this.stage.rescale(this.pacer.scale)
    void this.retune(chooseQuality(quality))
  }

  async retune(name: QualityName) {
    if (name === this.name) return
    this.name = name
    const quality = qualities[name]
    const build = getBuild(quality)
    this.pacer = this.createPacer()
    this.stage.tune(name)
    this.stage.rescale(1)
    this.building.tune(quality)
    this.items.reach = quality.view
    if (!sameBuild(build, this.build)) {
      this.wear(build)
      const ready = this.compile(build.effects)
      const samples = this.stage.sampleShaders()
      this.wear(this.build)
      void this.compile()
      await ready
      if (name !== this.name) return
      await this.rehearse(build, samples)
      if (name !== this.name) return
      this.build = build
      this.wear(build)
    }
    this.stage.route(build.effects)
  }

  private wear(build: Build) {
    this.stage.wear(build)
    this.building.wear(build)
    this.pond.wear(build.look)
    this.replica.wear(build.look)
  }

  private compile(effects?: boolean) {
    return this.reveal(() => this.stage.compile(effects))
  }

  private reveal<Result>(work: () => Result, only?: THREE.Object3D) {
    const states: { object: THREE.Object3D; visible: boolean; frustumCulled: boolean }[] = []
    this.stage.scene.traverse((object) => {
      if (object instanceof THREE.Light) return
      states.push({ object, visible: object.visible, frustumCulled: object.frustumCulled })
      object.visible = !only || !('material' in object)
      if (!(object instanceof THREE.BatchedMesh)) object.frustumCulled = false
    })
    only?.traverseAncestors((parent) => (parent.visible = true))
    if (only) only.visible = true
    const result = work()
    for (const { object, visible, frustumCulled } of states) Object.assign(object, { visible, frustumCulled })
    return result
  }

  private rehearse(build: Build, samples: THREE.Object3D[]) {
    return new Promise<void>((resolve) => {
      let frame = 0
      this.rehearsal = () => {
        if (frame++ % REHEARSAL_FRAMES) return
        const sample = samples.pop()
        if (sample) {
          this.wear(build)
          this.reveal(() => this.stage.draw(build.effects), sample)
          this.wear(this.build)
          return
        }
        this.rehearsal = null
        resolve()
      }
    })
  }

  get isRetuning() {
    return this.rehearsal !== null
  }

  pace(seconds: number) {
    this.framesPerSecond += (Math.min(1 / Math.max(seconds, 0.001), 999) - this.framesPerSecond) * 0.05
    if (this.rehearsal) return
    if (this.pacer.frame(seconds)) this.stage.rescale(this.pacer.scale)
    const lower = lowerQuality(this.name)
    if (this.choice.quality === 'auto' && this.pacer.exhausted && lower) void this.retune(lower)
  }

  render(dt: number) {
    this.accents.update(this.stage.camera.position)
    this.rehearsal?.()
    this.building.shoot(this.stage)
    this.stage.render(dt)
  }
}

import * as THREE from 'three'
import { Accents } from './accents.ts'
import type { Assets } from './assets.ts'
import { Actors, type Footfall } from './actors.ts'
import { Building } from './building.ts'
import { Items, Prototypes } from './items.ts'
import { OddityField } from './oddities.ts'
import { type Build, Pacer, type QualityName, buildOf, lowerQuality, qualities, sameBuild } from './quality.ts'
import { Scares } from './scares.ts'
import { Sites } from './sites.ts'
import { Stage } from './stage.ts'

const PRIMING_SCALE = 0.1
const ignoreShadow = THREE.Object3D.prototype.onBeforeShadow

const updateShadowProgram: typeof ignoreShadow = (_renderer, _object, _camera, _shadowCamera, _geometry, material) => {
  material.needsUpdate = true
}

export class View {
  readonly canvas = document.createElement('canvas')
  name: QualityName
  readonly stage: Stage
  readonly building: Building
  readonly items: Items
  readonly sites = new Sites()
  readonly scares: Scares
  readonly oddities: OddityField
  pacer = new Pacer()
  actors: Actors
  private readonly assets: Assets
  private readonly prototypes = new Prototypes()
  private readonly onStep: (footfall: Footfall) => void
  private readonly prepared: Promise<void>
  private build: Build
  private seats = 0
  private accents: Accents

  constructor(host: HTMLElement, assets: Assets, name: QualityName, onStep: (footfall: Footfall) => void) {
    host.replaceChildren(this.canvas)
    this.assets = assets
    this.name = name
    this.onStep = onStep
    this.stage = new Stage(this.canvas, assets, name)
    const { quality, scene } = this.stage
    this.build = buildOf(quality)
    this.building = new Building(assets, quality, this.stage.torch)
    this.items = new Items(this.prototypes, quality.view)
    this.scares = new Scares(assets, this.prototypes, this.building)
    this.oddities = new OddityField(assets, this.building.root)
    this.prepared = this.oddities.prepare(this.stage.renderer)
    this.actors = new Actors(assets, this.prototypes, 0, onStep)
    scene.add(this.building.root, this.items.root, this.sites.root, this.scares.root, this.oddities.root, this.actors.root)
    this.accents = this.shareLights()
    addEventListener('resize', () => this.stage.resize())
  }

  seat(seats: number) {
    if (seats === this.seats) return
    this.seats = seats
    this.stage.scene.remove(this.actors.root)
    this.actors = new Actors(this.assets, this.prototypes, seats, this.onStep)
    this.stage.scene.add(this.actors.root)
    this.stage.scene.remove(this.accents.root)
    this.accents = this.shareLights()
  }

  private shareLights() {
    const accents = new Accents([this.building.landmarks.root, this.scares.root, this.oddities.root, this.actors.root], this.seats > 0 ? 2 : 1)
    this.stage.scene.add(accents.root)
    return accents
  }

  async warm() {
    await this.prepared
    await this.compile()
    this.stage.rescale(PRIMING_SCALE)
    this.stage.torch.shadow.needsUpdate = true
    this.building.lamps.refreshShadows()
    this.reveal(() => this.stage.render(0))
    this.stage.rescale(this.pacer.scale)
  }

  async retune(name: QualityName) {
    if (name === this.name) return
    this.name = name
    const quality = qualities[name]
    const build = buildOf(quality)
    this.pacer = new Pacer()
    this.stage.tune(name)
    this.stage.rescale(1)
    this.building.tune(quality)
    this.items.reach = quality.view
    if (sameBuild(build, this.build)) return
    this.wear(build)
    const ready = this.compile(build.effects)
    this.wear(this.build)
    await ready
    if (name !== this.name) return
    this.build = build
    this.wear(build)
    this.stage.route(build.effects)
  }

  private wear(build: Build) {
    this.stage.wear(build)
    this.building.wear(build)
  }

  private compile(effects?: boolean) {
    return this.reveal(() => this.stage.compile(effects))
  }

  private reveal<Result>(work: () => Result) {
    const hidden: THREE.Object3D[] = []
    const culled: THREE.Object3D[] = []
    const casters: THREE.Object3D[] = []
    this.stage.scene.traverse((object) => {
      if (object.frustumCulled && !(object instanceof THREE.BatchedMesh)) {
        culled.push(object)
        object.frustumCulled = false
      }
      if (object.castShadow && !(object instanceof THREE.BatchedMesh) && !(object instanceof THREE.Light)) {
        casters.push(object)
        object.onBeforeShadow = updateShadowProgram
      }
      if (object.visible || object instanceof THREE.Light) return
      hidden.push(object)
      object.visible = true
    })
    const result = work()
    for (const object of hidden) object.visible = false
    for (const object of culled) object.frustumCulled = true
    for (const object of casters) object.onBeforeShadow = ignoreShadow
    return result
  }

  pace(seconds: number) {
    if (this.pacer.frame(seconds)) this.stage.rescale(this.pacer.scale)
    const lower = lowerQuality(this.name)
    if (this.pacer.exhausted && lower) void this.retune(lower)
  }

  render(dt: number) {
    this.accents.update(this.stage.camera.position)
    this.stage.render(dt)
  }
}

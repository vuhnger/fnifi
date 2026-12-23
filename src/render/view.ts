import * as THREE from 'three'
import type { Assets } from './assets.ts'
import { Actors, type Footfall } from './actors.ts'
import { Building } from './building.ts'
import { Items, Prototypes } from './items.ts'
import { OddityField } from './oddities.ts'
import { type Build, Pacer, type QualityName, buildOf, qualities, sameBuild } from './quality.ts'
import { Scares } from './scares.ts'
import { Sites } from './sites.ts'
import { Stage } from './stage.ts'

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

  constructor(host: HTMLElement, assets: Assets, name: QualityName, onStep: (footfall: Footfall) => void) {
    host.replaceChildren(this.canvas)
    this.assets = assets
    this.name = name
    this.onStep = onStep
    this.stage = new Stage(this.canvas, assets, name)
    const { quality, scene } = this.stage
    this.build = buildOf(quality)
    this.building = new Building(assets, quality)
    this.items = new Items(this.prototypes, quality.view)
    this.scares = new Scares(assets, this.prototypes, this.building)
    this.oddities = new OddityField(assets, this.building.root)
    this.prepared = this.oddities.prepare(this.stage.renderer)
    this.actors = new Actors(assets, this.prototypes, 0, onStep)
    scene.add(this.building.root, this.items.root, this.sites.root, this.scares.root, this.oddities.root, this.actors.root)
    addEventListener('resize', () => this.stage.resize())
  }

  seat(seats: number) {
    if (seats === this.seats) return
    this.seats = seats
    this.stage.scene.remove(this.actors.root)
    this.actors = new Actors(this.assets, this.prototypes, seats, this.onStep)
    this.stage.scene.add(this.actors.root)
  }

  async warm() {
    await this.prepared
    await this.compile()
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
    const hidden: THREE.Object3D[] = []
    for (const root of [this.actors.root, this.scares.root, this.oddities.root, this.items.root]) {
      root.traverse((object) => {
        if (object.visible || object instanceof THREE.Light) return
        hidden.push(object)
        object.visible = true
      })
    }
    const ready = this.stage.compile(effects)
    for (const object of hidden) object.visible = false
    return ready
  }

  pace(seconds: number) {
    if (this.pacer.frame(seconds)) this.stage.rescale(this.pacer.scale)
  }
}

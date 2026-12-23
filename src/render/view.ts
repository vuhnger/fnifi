import * as THREE from 'three'
import type { Assets } from './assets.ts'
import { Actors, type Footfall } from './actors.ts'
import { Building } from './building.ts'
import { Items, Prototypes } from './items.ts'
import { OddityField } from './oddities.ts'
import { Pacer, type QualityName } from './quality.ts'
import { Scares } from './scares.ts'
import { Sites } from './sites.ts'
import { Stage } from './stage.ts'

export class View {
  readonly canvas = document.createElement('canvas')
  readonly name: QualityName
  readonly stage: Stage
  readonly building: Building
  readonly items: Items
  readonly sites = new Sites()
  readonly scares: Scares
  readonly oddities: OddityField
  readonly pacer = new Pacer()
  actors: Actors
  private readonly assets: Assets
  private readonly prototypes = new Prototypes()
  private readonly onStep: (footfall: Footfall) => void
  private readonly abort = new AbortController()
  private readonly prepared: Promise<void>
  private seats = 0

  constructor(host: HTMLElement, assets: Assets, name: QualityName, onStep: (footfall: Footfall) => void) {
    host.replaceChildren(this.canvas)
    this.assets = assets
    this.name = name
    this.onStep = onStep
    this.stage = new Stage(this.canvas, assets, name)
    const { quality, scene } = this.stage
    this.building = new Building(assets, quality)
    this.items = new Items(this.prototypes, quality.view)
    this.scares = new Scares(assets, this.prototypes, this.building)
    this.oddities = new OddityField(assets, this.building.root)
    this.prepared = this.oddities.prepare(this.stage.renderer)
    this.actors = new Actors(assets, this.prototypes, 0, onStep)
    scene.add(this.building.root, this.items.root, this.sites.root, this.scares.root, this.oddities.root, this.actors.root)
    addEventListener('resize', () => this.stage.resize(), { signal: this.abort.signal })
    this.stage.resize()
  }

  seat(seats: number) {
    if (seats === this.seats) return
    this.seats = seats
    this.stage.scene.remove(this.actors.root)
    this.actors = new Actors(this.assets, this.prototypes, seats, this.onStep)
    this.stage.scene.add(this.actors.root)
  }

  async warm() {
    const { stage } = this
    await this.prepared
    const hidden: THREE.Object3D[] = []
    for (const root of [this.actors.root, this.scares.root, this.oddities.root, this.items.root]) {
      root.traverse((object) => {
        if (object.visible || object instanceof THREE.Light) return
        hidden.push(object)
        object.visible = true
      })
    }
    await stage.compile()
    for (const object of hidden) object.visible = false
  }

  pace(seconds: number) {
    if (this.pacer.frame(seconds)) this.stage.rescale(this.pacer.scale)
  }

  dispose() {
    this.abort.abort()
    this.stage.dispose()
    this.canvas.remove()
  }
}

import * as THREE from 'three'
import type { OddityKind, OddityView } from '../../../shared/oddities/oddity.ts'
import type { Assets } from '../engine/assets.ts'
import { Chairs } from './pieces/chairs.ts'
import { Coffee } from './pieces/coffee.ts'
import { Lift } from './pieces/lift.ts'
import { Printer } from './pieces/printer.ts'
import { Projector } from './pieces/projector.ts'
import { Sleeper } from './pieces/sleeper.ts'
import { Lecture } from './pieces/lecture.ts'
import { Robot } from './pieces/robot.ts'
import { typefaces } from '../engine/fonts.ts'
import type { Act, Glow } from './pieces/act.ts'

export class OddityField {
  readonly root = new THREE.Group()
  private readonly acts: Record<Exclude<OddityKind, 'steps'>, Act>
  private readonly light = new THREE.PointLight(0xffffff, 0, 12, 1.6)

  private readonly robot = new Robot()
  private readonly assets: Assets

  constructor(assets: Assets, building: THREE.Object3D) {
    this.assets = assets
    this.acts = {
      lecture: new Lecture(assets),
      robot: this.robot,
      printer: new Printer(),
      coffee: new Coffee(),
      lift: new Lift(),
      projector: new Projector(),
      chairs: new Chairs(assets, building),
      sleeper: new Sleeper(assets),
    }
    this.root.add(this.light, ...Object.values(this.acts).map((act) => act.root))
  }

  async prepare(renderer: THREE.WebGLRenderer) {
    this.robot.prepare(renderer, this.assets)
    await typefaces
  }

  sync(views: OddityView[], powered: boolean) {
    for (const [kind, act] of Object.entries(this.acts)) act.show(views.find((view) => view.kind === kind) ?? null, powered)
  }

  update(dt: number, time: number, eye: THREE.Vector3) {
    let nearest: Glow | null = null
    for (const act of Object.values(this.acts)) {
      act.update(dt, time, eye)
      if (act.glow?.intensity && (!nearest || act.glow.position.distanceTo(eye) < nearest.position.distanceTo(eye))) nearest = act.glow
    }
    this.light.intensity = nearest?.intensity ?? 0
    if (!nearest) return
    this.light.position.copy(nearest.position)
    this.light.color.setHex(nearest.color)
    this.light.distance = nearest.distance
  }
}

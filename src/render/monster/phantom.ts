import * as THREE from 'three'
import type { MonsterView } from '../../../shared/game/state.ts'
import { perform } from '../characters/acting.ts'
import type { Assets } from '../engine/assets.ts'
import { type Footfall, place, Stride } from '../characters/motion.ts'
import { strideAt } from './movement/movement.ts'
import { Pantemannen } from './pantemannen.ts'
import type { Surgeon } from './surgeon.ts'
import type { Variant } from './variants.ts'

const SURGEON_GLINT = 0.35

export class Phantom {
  readonly body: Pantemannen
  private readonly stride = new Stride()

  constructor(assets: Assets) {
    this.body = new Pantemannen(assets)
    this.body.root.traverse((part) => (part.castShadow = true))
    this.body.root.visible = false
  }

  hide() {
    this.body.root.visible = false
  }

  play(dt: number, view: MonsterView, variant: Variant, eye: THREE.Vector3, isSeen: boolean, onStep: (footfall: Footfall) => void) {
    const { body, stride } = this
    if (body.variant !== variant) body.become(variant)
    if (!body.root.visible && view.state === 'attack') body.mouth = 1
    body.root.visible = true
    body.crawl(view.cling > 0 ? 1 : 0, Math.max(0, view.cling))
    perform(body, view, view, dt, eye, isSeen)
    if (view.cling <= 0 && stride.step(view.speed * dt, strideAt(view.speed) / 2)) onStep({ monster: true, x: view.x, y: body.root.position.y, z: view.z, speed: view.speed })
  }

  pose(dt: number, view: MonsterView, surgeon: Surgeon, eye: THREE.Vector3) {
    this.hide()
    place(surgeon.root, view)
    surgeon.root.visible = true
    surgeon.act('stalk', 'knife')
    surgeon.glint(SURGEON_GLINT)
    surgeon.watch(eye)
    surgeon.lamp.value = 0
    surgeon.update(dt, view.speed)
  }
}

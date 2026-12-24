import * as THREE from 'three'
import { type Arrangement, type ArrangementKind, planArrangements, rearrange } from '../../../shared/arrangements.ts'
import type { Watcher } from '../../../shared/glimpse.ts'
import { bearing, distance } from '../../../shared/math.ts'
import type { Restless } from '../../../shared/restless.ts'
import { createRng } from '../../../shared/rng.ts'
import { levelOf, merged } from '../oddities/shapes.ts'
import { boots, glasses, nest, paperHands, pencils, teeth } from './arrangements/belongings.ts'
import { cake, lunch, meal, mugs } from './arrangements/food.ts'
import type { Scene } from './arrangements/pieces.ts'
import { cards, chess, doll, figures } from './arrangements/toys.ts'

const VISIBLE_WITHIN = 14

export const scenes: Record<ArrangementKind, Scene> = { chess, cake, figures, teeth, paperHands, doll, pencils, lunch, meal, boots, glasses, cards, mugs, nest }

type Placed = { place: Arrangement; draw: ReturnType<Scene>; state: Restless; mesh: THREE.Mesh; shown: number }

export class Arrangements {
  readonly root = new THREE.Group()
  moved: Arrangement | null = null
  private readonly material: THREE.Material
  private placed: Placed[] = []

  constructor(material: THREE.Material) {
    this.material = material
  }

  arrange(variant: number, night: number, players: number) {
    for (const { mesh } of this.placed) mesh.geometry.dispose()
    this.root.clear()
    this.placed = planArrangements(variant, night).map((place) => {
      const rng = createRng(place.seed)
      const mesh = new THREE.Mesh(undefined, this.material)
      mesh.position.set(place.x, levelOf(place.floor) + place.y, place.z)
      mesh.receiveShadow = true
      mesh.visible = false
      this.root.add(mesh)
      return { place, draw: scenes[place.kind](rng, players), state: rearrange(place, night), mesh, shown: -1 }
    })
  }

  update(dt: number, watched: Watcher, watchers: readonly Watcher[]) {
    this.moved = null
    for (const placed of this.placed) {
      const { place, state, mesh } = placed
      const before = state.turned
      state.update(dt, watchers)
      if (state.turned > before) this.moved = place
      mesh.visible = place.floor === watched.floor && distance(place, watched) < VISIBLE_WITHIN
      if (mesh.visible && placed.shown !== state.turned) this.show(placed, watched)
    }
  }

  private show(placed: Placed, watched: Watcher) {
    const { place, state, mesh } = placed
    placed.shown = state.turned
    mesh.geometry.dispose()
    mesh.geometry = merged(placed.draw(state.turned))
    mesh.rotation.y = bearing(place, watched)
  }
}

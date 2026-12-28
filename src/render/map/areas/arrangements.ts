import * as THREE from 'three'
import { type Arrangement, type ArrangementKind, planArrangements, rearrange } from '../../../../shared/map/furniture/arrangements.ts'
import { type FloorKind, planFloorArrangements, startle } from '../../../../shared/map/furniture/floorArrangements.ts'
import type { Watcher } from '../../../../shared/oddities/glimpse.ts'
import { bearing, distance } from '../../../../shared/common/math.ts'
import { Restless } from '../../../../shared/map/furniture/restless.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { getFloorLevel, merged } from '../../engine/shapes.ts'
import { boots, glasses, nest, paperHands, pencils, teeth } from './arrangements/belongings.ts'
import { floorScenes, lights } from './arrangements/floor.ts'
import { cake, lunch, meal, mugs } from './arrangements/food.ts'
import type { Light, Scene } from './arrangements/pieces.ts'
import { cards, chess, doll, figures } from './arrangements/toys.ts'

const VISIBLE_WITHIN = 14

export const scenes: Record<ArrangementKind, Scene> = { chess, cake, figures, teeth, paperHands, doll, pencils, lunch, meal, boots, glasses, cards, mugs, nest }

export const glowing = { warm: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.72, 0.2) }), red: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.012, 0.006) }) }

type AnyKind = ArrangementKind | FloorKind
type State = Pick<Restless, 'turned' | 'update'>
type Placed = { place: Arrangement<AnyKind>; draw: ReturnType<Scene>; light?: ReturnType<Light>; state: State; mesh: THREE.Mesh; lit: THREE.Mesh; shown: number }

const planned = (variant: number, night: number): { place: Arrangement<AnyKind>; state: State; scene: Scene; light?: Light }[] => [
  ...planArrangements(variant, night).map((place) => ({ place, state: rearrange(place, night), scene: scenes[place.kind] })),
  ...planFloorArrangements(variant, night).map((place) => ({ place, state: startle(place), scene: floorScenes[place.kind], light: lights[place.kind] })),
]

export class Arrangements {
  readonly root = new THREE.Group()
  moved: Arrangement<AnyKind> | null = null
  private readonly material: THREE.Material
  private placed: Placed[] = []

  constructor(material: THREE.Material) {
    this.material = material
  }

  arrange(variant: number, night: number, players: number) {
    for (const { mesh, lit } of this.placed) for (const { geometry } of [mesh, lit]) geometry.dispose()
    this.root.clear()
    this.placed = planned(variant, night).map(({ place, state, scene, light }) => {
      const [mesh, lit] = [new THREE.Mesh(undefined, this.material), new THREE.Mesh(undefined, glowing.warm)]
      mesh.position.set(place.x, getFloorLevel(place.floor) + place.y, place.z)
      mesh.receiveShadow = true
      mesh.visible = lit.visible = false
      mesh.add(lit)
      this.root.add(mesh)
      return { place, draw: scene(createRng(place.seed), players), light: light?.(createRng(place.seed)), state, mesh, lit, shown: -1 }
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
    const { place, state, mesh, lit } = placed
    if (placed.shown < 0 || state instanceof Restless) mesh.rotation.y = bearing(place, watched)
    placed.shown = state.turned
    mesh.geometry.dispose()
    mesh.geometry = merged(placed.draw(state.turned))
    const light = placed.light?.(state.turned)
    lit.visible = Boolean(light?.shapes.length)
    if (!light || !lit.visible) return
    lit.geometry.dispose()
    lit.geometry = merged(light.shapes)
    lit.material = glowing[light.color]
  }
}

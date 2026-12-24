import * as THREE from 'three'
import { distance } from '../../../shared/common/math.ts'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { type Item, type ItemKind, itemKinds } from '../../../shared/game/rules.ts'
import { createItem } from './bottles.ts'
import { assignDepthMaterials } from '../engine/depth.ts'

export class Prototypes {
  private readonly made = new Map<ItemKind, THREE.Group>()

  readonly create = (kind: ItemKind) => {
    let original = this.made.get(kind)
    if (!original) this.made.set(kind, (original = createItem(kind)))
    const copy = original.clone()
    assignDepthMaterials(copy)
    return copy
  }
}

export class Items {
  readonly root = new THREE.Group()
  private readonly shown = new Map<number, { item: Item; object: THREE.Object3D }>()
  private readonly prototypes: Prototypes
  reach: number

  constructor(prototypes: Prototypes, reach: number) {
    this.prototypes = prototypes
    this.reach = reach
    const samples = new THREE.Group()
    samples.visible = false
    samples.add(...itemKinds.map(prototypes.create))
    this.root.add(samples)
  }

  sync(items: Item[]) {
    const present = new Set(items.map((item) => item.id))
    for (const [id, { object }] of this.shown) {
      if (present.has(id)) continue
      this.root.remove(object)
      this.shown.delete(id)
    }
    for (const item of items) {
      let entry = this.shown.get(item.id)
      if (entry && entry.item.kind !== item.kind) {
        this.root.remove(entry.object)
        entry = undefined
      }
      if (!entry) {
        entry = { item, object: this.prototypes.create(item.kind) }
        entry.object.rotation.y = item.id * 2.4
        this.root.add(entry.object)
        this.shown.set(item.id, entry)
      }
      entry.item = item
      entry.object.position.set(item.x, item.floor * FLOOR_HEIGHT + item.y, item.z)
    }
  }

  update(eye: THREE.Vector3) {
    for (const { object } of this.shown.values()) {
      object.visible = Math.abs(object.position.y - eye.y) < FLOOR_HEIGHT && distance(object.position, eye) < this.reach
    }
  }
}

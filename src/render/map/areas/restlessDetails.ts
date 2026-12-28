import * as THREE from 'three'
import type { Floor } from '../../../../shared/map/building.ts'
import type { Watcher } from '../../../../shared/oddities/glimpse.ts'
import type { Restless } from '../../../../shared/map/furniture/restless.ts'
import { BOOK_STACK, BUCKET, LADLES, LAID_TABLE, layTable, rollBucket, stackBooks, takeLadles } from '../../../../shared/map/furniture/roomDetails.ts'
import { getFloorLevel, merged } from '../../engine/shapes.ts'
import { createBookStack } from './bookStack.ts'
import { createLadles } from './ladles.ts'
import { createMopBucket } from './mopBucket.ts'
import { createSettings } from './placeSetting.ts'

type Detail = { floor: Floor; mesh: THREE.Mesh; start(night: number, players: number): Restless; show(turned: number): void; state: Restless; shown: number }

function createGrowing(parts: THREE.BufferGeometry[], material: THREE.Material, countAt = (turned: number) => turned) {
  const geometry = merged(parts)
  const size = parts[0].attributes.position.count
  return { mesh: new THREE.Mesh(geometry, material), show: (turned: number) => geometry.setDrawRange(0, countAt(turned) * size) }
}

function createRolling(material: THREE.Material) {
  const mesh = new THREE.Mesh(createMopBucket(), material)
  return {
    mesh,
    show(turned: number) {
      const { x, z } = BUCKET.path[turned]
      mesh.position.set(x, getFloorLevel(BUCKET.floor), z)
      mesh.rotation.y = turned * 2.4
    },
  }
}

export class RestlessDetails {
  readonly root = new THREE.Group()
  private readonly details: Detail[]

  constructor(material: THREE.Material) {
    this.details = [
      { floor: LAID_TABLE.floor, start: (_: number, players: number) => layTable(players), ...createGrowing(createSettings(), material) },
      { floor: BOOK_STACK.floor, start: stackBooks, ...createGrowing(createBookStack(), material) },
      { floor: LADLES.floor, start: takeLadles, ...createGrowing(createLadles(), material, (gone) => LADLES.count - gone) },
      { floor: BUCKET.floor as Floor, start: rollBucket, ...createRolling(material) },
    ].map((detail) => ({ ...detail, state: detail.start(1, 1), shown: -1 }))
    for (const { mesh } of this.details) {
      mesh.castShadow = mesh.receiveShadow = true
      this.root.add(mesh)
    }
  }

  setNight(night: number, players: number) {
    for (const detail of this.details) {
      detail.state = detail.start(night, players)
      detail.shown = -1
    }
  }

  update(dt: number, floor: Floor, watchers: readonly Watcher[]) {
    for (const detail of this.details) {
      detail.state.update(dt, watchers)
      detail.mesh.visible = detail.floor === floor
      if (detail.state.turned === detail.shown) continue
      detail.shown = detail.state.turned
      detail.show(detail.shown)
    }
  }
}

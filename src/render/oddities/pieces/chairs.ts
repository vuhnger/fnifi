import * as THREE from 'three'
import { bearing } from '../../../../shared/common/math.ts'
import { roomAt } from '../../../../shared/map/building.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import type { Assets } from '../../engine/assets.ts'
import { placement } from '../../map/props/props.ts'
import type { Act } from './act.ts'
import { at } from '../../engine/shapes.ts'

export class Chairs implements Act {
  readonly root = new THREE.Group()
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly moved: { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 }[] = []
  private view: OddityView | null = null

  constructor(assets: Assets, building: THREE.Object3D) {
    const shapes = new Set<THREE.BufferGeometry>()
    assets.models.SchoolChair_01.traverse((object) => object instanceof THREE.Mesh && shapes.add(object.geometry))
    building.traverse((object) => object instanceof THREE.InstancedMesh && shapes.has(object.geometry) && this.meshes.push(object))
  }

  show(view: OddityView | null) {
    if (view?.id === this.view?.id) return
    this.view = view
    for (const { mesh, index, matrix } of this.moved.splice(0)) {
      mesh.setMatrixAt(index, matrix)
      mesh.instanceMatrix.needsUpdate = true
    }
    const room = view && roomAt(view.floor, view.x, view.z)
    if (view && room) this.face(view, props.filter((prop) => prop.model === 'chair' && prop.floor === view.floor && prop.room === room.id))
  }

  private face(view: OddityView, chairs: Prop[]) {
    const door = at(view.x + Math.sin(view.yaw) * 30, 0, view.z + Math.cos(view.yaw) * 30)
    const homes = chairs.map((prop) => ({
      home: placement(prop),
      turned: placement({ ...prop, yaw: bearing(prop, door) }).multiply(placement(prop).invert()),
    }))
    const matrix = new THREE.Matrix4()
    const [spot, home] = [at(0, 0, 0), at(0, 0, 0)]
    for (const mesh of this.meshes) {
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix)
        spot.setFromMatrixPosition(matrix)
        const match = homes.find((entry) => home.setFromMatrixPosition(entry.home).distanceTo(spot) < 0.12)
        if (!match) continue
        this.moved.push({ mesh, index, matrix: matrix.clone() })
        mesh.setMatrixAt(index, matrix.premultiply(match.turned))
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }

  update() {}
}

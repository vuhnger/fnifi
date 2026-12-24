import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import type { MournerView } from '../../../shared/oddities/mourners.ts'
import { MOURNERS } from '../../../shared/game/rules.ts'
import type { Assets } from '../engine/assets.ts'
import { carveMourner } from './mournerFigure.ts'

const POSES = [0, 0.35, 0.7, 1]
const FALSE_STATUES = 1

export class MournerField {
  readonly root = new THREE.Group()
  private readonly figures: THREE.BufferGeometry[]
  private readonly meshes: THREE.Mesh[]

  constructor(assets: Assets) {
    const { map, normalMap } = assets.surfaces.brushed_concrete
    const stone = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.88, side: THREE.DoubleSide })
    this.figures = POSES.map((reveal) => carveMourner(assets, reveal))
    this.meshes = Array.from({ length: Math.max(...MOURNERS.perNight) + FALSE_STATUES }, () => new THREE.Mesh(this.figures[0], stone))
    for (const mesh of this.meshes) this.root.add(Object.assign(mesh, { castShadow: true, receiveShadow: true, visible: false }))
  }

  sync(views: MournerView[], eye: THREE.Vector3) {
    this.meshes.forEach((mesh, index) => {
      const view = views[index]
      mesh.visible = !!view && Math.abs(eye.y - view.floor * FLOOR_HEIGHT) < FLOOR_HEIGHT
      if (!view) return
      mesh.geometry = this.figures[Math.round(view.reveal * (POSES.length - 1))]!
      mesh.position.set(view.x, view.floor * FLOOR_HEIGHT, view.z)
      mesh.rotation.y = view.yaw
    })
  }
}

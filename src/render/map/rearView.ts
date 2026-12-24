import * as THREE from 'three'
import { FLOOR_HEIGHT, type Rect } from '../../../shared/map/building.ts'
import { clamp } from '../../../shared/common/math.ts'
import type { Assets } from '../engine/assets.ts'
import { gloom, sculpt } from '../oddities/pieces/figures.ts'

const BEHIND = 1.9
const ASIDE = 0.5
const LENS_HEIGHT = 2.15
const MARGIN = 0.35

export class RearView {
  readonly sitter = new THREE.Group()
  readonly camera: THREE.PerspectiveCamera
  private readonly ahead = new THREE.Vector3()

  constructor(assets: Assets, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.05, 40)
    const { body, head } = sculpt(assets, 'student1', 'idle')
    const cloth = gloom()
    this.sitter.add(new THREE.Mesh(body, cloth), new THREE.Mesh(head, cloth))
    this.sitter.visible = false
  }

  follow(viewer: THREE.Camera, floor: number, { x0, x1, z0, z1 }: Rect) {
    const level = floor * FLOOR_HEIGHT
    const ahead = viewer.getWorldDirection(this.ahead).setY(0).normalize()
    const { x, z } = viewer.position
    this.sitter.position.set(x, level, z)
    this.sitter.rotation.y = Math.atan2(ahead.x, ahead.z)
    this.camera.position.set(clamp(x - ahead.x * BEHIND + ahead.z * ASIDE, x0 + MARGIN, x1 - MARGIN), level + LENS_HEIGHT, clamp(z - ahead.z * BEHIND - ahead.x * ASIDE, z0 + MARGIN, z1 - MARGIN))
    this.camera.lookAt(x + ahead.x, level + 1.35, z + ahead.z)
  }
}

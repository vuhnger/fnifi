import * as THREE from 'three'
import { approach, clamp } from '../../../shared/common/math.ts'

const DRAWN_IN = 0.7
const LET_GO = 4
const PULL = 0.95
const FILL = 0.62
const MOST_ZOOM = 3.4

const aim = new THREE.Object3D()

export class Gaze {
  zoom = 0
  private share = 0

  update(dt: number, camera: THREE.PerspectiveCamera, surface: THREE.Object3D, isDrawn: boolean) {
    this.share += (Number(isDrawn) - this.share) * approach(dt, isDrawn ? DRAWN_IN : LET_GO)
    if (this.share < 0.01) return this.release()
    aim.position.copy(surface.position)
    aim.lookAt(camera.position)
    const width = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * camera.position.distanceTo(surface.position)
    camera.quaternion.slerp(aim.quaternion, this.share * PULL)
    this.zoom = this.share * (clamp((FILL * width) / surface.scale.x, 1, MOST_ZOOM) - 1)
  }

  release() {
    this.zoom = this.share = 0
  }
}

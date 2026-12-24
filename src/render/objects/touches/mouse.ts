import * as THREE from 'three'
import { at, merged, painted, rod } from '../../oddities/pieces/shapes.ts'

const FUR = 0x3a322a
const SPEED = 2.6
const ACROSS = 2.4
const HOLE = 0.75

function createMouse() {
  const body = painted(new THREE.SphereGeometry(1, 10, 7).scale(0.019, 0.018, 0.038).translate(0, 0.019, 0), FUR)
  const head = painted(new THREE.SphereGeometry(1, 8, 6).scale(0.012, 0.012, 0.02).translate(0, 0.02, 0.043), FUR)
  const ears = [-0.009, 0.009].map((x) => painted(new THREE.SphereGeometry(0.0075, 6, 4).scale(1, 1, 0.4).translate(x, 0.034, 0.036), 0x6d544a))
  const tail = [rod(0x6d544a, at(0, 0.012, -0.034), at(0.012, 0.005, -0.075), 0.0022, 0.0016, 5), rod(0x6d544a, at(0.012, 0.005, -0.075), at(-0.004, 0.004, -0.115), 0.0016, 0.0008, 5)]
  return merged([body, head, ...ears, ...tail])
}

export class Mouse {
  readonly mesh = new THREE.Mesh(createMouse(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
  private path: THREE.Vector3[] = []
  private run = 0

  constructor() {
    this.mesh.visible = false
  }

  start(matrix: THREE.Matrix4, side: number) {
    this.path = [at(0, 0, 0.1), at(side * 0.25, 0, 0.42), at(side * ACROSS * 0.6, 0, 0.34), at(side * ACROSS, 0, 0.1), at(side * (ACROSS + 0.2), 0, -HOLE)].map((point) => point.applyMatrix4(matrix))
    this.run = 0
    this.mesh.visible = true
  }

  clear() {
    this.mesh.visible = false
  }

  update(dt: number) {
    if (!this.mesh.visible) return
    this.run += dt * SPEED * (0.75 + 0.45 * Math.sin(this.run * 9))
    let left = this.run
    for (let i = 1; i < this.path.length; i++) {
      const [from, to] = [this.path[i - 1], this.path[i]]
      const length = from.distanceTo(to)
      if (left <= length) return this.place(from, to, left / length)
      left -= length
    }
    this.clear()
  }

  private place(from: THREE.Vector3, to: THREE.Vector3, share: number) {
    this.mesh.position.lerpVectors(from, to, share)
    this.mesh.lookAt(to)
    this.mesh.position.y += Math.abs(Math.sin(this.run * 26)) * 0.006
  }
}

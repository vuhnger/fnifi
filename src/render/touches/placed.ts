import * as THREE from 'three'

export abstract class PlacedEffect {
  readonly root = new THREE.Group()
  private age = 0
  private left = 0

  constructor() {
    this.root.visible = false
  }

  start(matrix: THREE.Matrix4, seconds: number) {
    matrix.decompose(this.root.position, this.root.quaternion, this.root.scale)
    this.age = 0
    this.left = seconds
    this.root.visible = true
  }

  clear() {
    this.root.visible = false
  }

  update(dt: number) {
    if (!this.root.visible) return
    this.age += dt
    this.left -= dt
    if (this.left > 0) this.draw(this.age, this.left)
    else this.clear()
  }

  protected abstract draw(age: number, left: number): void
}

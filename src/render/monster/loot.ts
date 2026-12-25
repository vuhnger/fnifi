import * as THREE from 'three'
import { clamp } from '../../../shared/common/math.ts'

const HOLDS = [[0.052, -0.125], [0.101, -0.173], [0.118, -0.107]].map(([z, y]) => new THREE.Vector3(0, y, z))
const UPRIGHT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)
const GRIP_SHARE = 0.45
const FIRST_SECONDS = 0.35
const BETWEEN_SECONDS = 0.22
const FLIGHT_SECONDS = 0.5
const ARC = 0.16

const start = new THREE.Vector3()
const size = new THREE.Vector3()
const bounds = new THREE.Box3()

export class Loot {
  readonly root = new THREE.Group()
  private readonly from = new THREE.Vector3()
  private time = 0

  take(bottles: readonly THREE.Object3D[], from: THREE.Vector3) {
    this.from.copy(from)
    this.time = 0
    this.root.clear()
    bottles.slice(0, HOLDS.length).forEach((bottle, index) => {
      const holder = new THREE.Group()
      bottle.position.set(0, -GRIP_SHARE * bounds.setFromObject(bottle).getSize(size).y, 0)
      holder.position.copy(HOLDS[index])
      holder.quaternion.copy(UPRIGHT)
      holder.visible = false
      this.root.add(holder.add(bottle))
    })
  }

  drop() {
    this.root.clear()
  }

  get isEmpty() {
    return this.root.children.length === 0
  }

  update(dt: number) {
    if (this.isEmpty) return
    this.time += dt
    this.root.worldToLocal(start.copy(this.from))
    this.root.children.forEach((holder, index) => {
      const flown = clamp((this.time - FIRST_SECONDS - index * BETWEEN_SECONDS) / FLIGHT_SECONDS, 0, 1)
      holder.visible = flown > 0
      holder.position.lerpVectors(start, HOLDS[index], flown * flown * (3 - 2 * flown))
      holder.position.z += Math.sin(flown * Math.PI) * ARC
    })
  }
}

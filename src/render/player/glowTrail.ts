import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import type { Mark } from '../../../shared/player/trail.ts'
import { FOOT, SOLE, drawPrint, sideOf } from '../oddities/mishaps/prints.ts'
import { merged } from '../oddities/pieces/shapes.ts'

const SECONDS = 16
const FADE_SECONDS = 5
const GLOW = 1.6
const HALF_GAIT = 0.11
const ABOVE_FLOOR = 0.012

const place = ({ floor, x, z, yaw }: Mark, side: number) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, yaw + Math.PI, 0, 'YXZ')).setPosition(x + Math.cos(yaw) * side * HALF_GAIT, floor * FLOOR_HEIGHT + ABOVE_FLOOR, z - Math.sin(yaw) * side * HALF_GAIT)

export class GlowTrail {
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x5f7dff })
  readonly mesh = new THREE.Mesh(drawPrint(SOLE, 1), this.material)
  private left = 0

  constructor() {
    this.mesh.visible = false
  }

  play(marks: readonly Mark[]) {
    this.mesh.geometry.dispose()
    this.mesh.visible = marks.length > 0
    if (marks.length === 0) return
    const prints = [false, true].map((isBare) => [-1, 1].map((side) => drawPrint(isBare ? FOOT : SOLE, side)))
    this.mesh.geometry = merged(marks.map((mark, index) => prints[Number(mark.isBare)]![index % 2]!.clone().applyMatrix4(place(mark, sideOf(index)))))
    this.left = SECONDS
  }

  clear() {
    this.mesh.visible = false
  }

  update(dt: number) {
    if (!this.mesh.visible) return
    this.left -= dt
    this.material.emissiveIntensity = GLOW * Math.min(1, this.left / FADE_SECONDS)
    if (this.left <= 0) this.clear()
  }
}

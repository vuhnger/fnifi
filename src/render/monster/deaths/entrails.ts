import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { UP } from '../../engine/geometry.ts'

const RINGS = 220
const SIDES = 10
const HEAP = 0.42
const ROPE = 0.82
const THICKNESS = 0.0165
const PINCHES = 38
const GRIP = 6
const FRESH = new THREE.Color(0.42, 0.1, 0.085)
const PALE = new THREE.Color(0.5, 0.24, 0.17)
const DARK = new THREE.Color(0.1, 0.008, 0.007)

const here = new THREE.Vector3()
const held = new THREE.Vector3()
const next = new THREE.Vector3()
const along = new THREE.Vector3()
const normal = new THREE.Vector3()
const across = new THREE.Vector3()
const out = new THREE.Vector3()
const color = new THREE.Color()

const ripple = (at: number) => Math.sin(at * 7.3) * 0.5 + Math.sin(at * 17.9 + 1.3) * 0.3 + Math.sin(at * 41.1 + 4) * 0.2

export const createFleshMaterial = (roughness = 0.16) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness })

export class Entrails {
  readonly mesh: THREE.Mesh
  private readonly positions: THREE.BufferAttribute
  private readonly normals: THREE.BufferAttribute

  constructor() {
    const geometry = new THREE.BufferGeometry()
    const count = RINGS * (SIDES + 1)
    this.positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.normals = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const colors: number[] = []
    const index: number[] = []
    for (let ring = 0; ring < RINGS; ring++) {
      for (let side = 0; side <= SIDES; side++) {
        const stain = ripple(ring * 0.21 + Math.sin((side / SIDES) * TAU) * 1.7)
        color.copy(FRESH).lerp(PALE, THREE.MathUtils.clamp(0.4 + stain * 0.7, 0, 1)).lerp(DARK, THREE.MathUtils.smoothstep(ripple(ring * 0.093 + side * 0.4 + 9), 0.05, 0.6) * 0.85)
        colors.push(...color)
        const corner = ring * (SIDES + 1) + side
        if (ring < RINGS - 1 && side < SIDES) index.push(corner, corner + 1, corner + SIDES + 1, corner + 1, corner + SIDES + 2, corner + SIDES + 1)
      }
    }
    geometry.setIndex(index)
    geometry.setAttribute('position', this.positions)
    geometry.setAttribute('normal', this.normals)
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    this.mesh = new THREE.Mesh(geometry, createFleshMaterial())
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
  }

  draw(wound: THREE.Vector3, hand: THREE.Vector3, yaw: number, opened: number, pulled: number, time: number) {
    normal.set(1, 0, 0)
    held.lerpVectors(wound, hand, Math.min(1, pulled * GRIP))
    for (let ring = 0; ring < RINGS; ring++) {
      const share = ring / (RINGS - 1)
      this.pathAt(here, share, wound, held, yaw, opened, pulled, time)
      this.pathAt(next, share + 0.002, wound, held, yaw, opened, pulled, time)
      along.subVectors(next, here).normalize()
      normal.addScaledVector(along, -normal.dot(along)).normalize()
      across.crossVectors(along, normal)
      const end = Math.min(1, (RINGS - 1 - ring) / 3, ring / 3)
      const radius = THICKNESS * Math.sqrt(end) * (0.4 + 0.6 * opened) * (1 + 0.1 * pulled * Math.sin(share * PINCHES * TAU + 3 * ripple(share * 9)) + (0.06 + 0.14 * pulled) * ripple(share * 23))
      for (let side = 0; side <= SIDES; side++) {
        const angle = (side / SIDES) * TAU
        out.copy(normal).multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle))
        const corner = ring * (SIDES + 1) + side
        this.normals.setXYZ(corner, out.x, out.y, out.z)
        this.positions.setXYZ(corner, here.x + out.x * radius, here.y + out.y * radius, here.z + out.z * radius)
      }
    }
    this.positions.needsUpdate = this.normals.needsUpdate = true
  }

  private pathAt(at: THREE.Vector3, share: number, wound: THREE.Vector3, hand: THREE.Vector3, yaw: number, opened: number, pulled: number, time: number) {
    if (share < HEAP) {
      const way = share / HEAP
      const spill = (0.35 + 0.65 * pulled) * opened * Math.min(1, (1 - way) * 6)
      const lengthwise = 0.095 * Math.sin(way * 23 + 0.4) + 0.025 * Math.sin(way * 51)
      const crosswise = 0.052 * Math.sin(way * 37 + 2) + 0.022 * Math.sin(way * 14)
      const sin = Math.sin(yaw)
      const cos = Math.cos(yaw)
      at.set(sin * lengthwise - cos * crosswise, 0, cos * lengthwise + sin * crosswise).multiplyScalar(spill).add(wound)
      at.y += -0.03 + (0.034 + 0.02 * Math.sin(way * 29 + 1) + 0.012 * Math.sin(way * 61)) * opened
      return at
    }
    if (share < ROPE) {
      const way = (share - HEAP) / (ROPE - HEAP)
      const slack = Math.sin(way * Math.PI) * pulled
      at.lerpVectors(wound, hand, way)
      at.x += Math.sin(way * 19 + time * 1.3) * 0.022 * slack
      at.z += Math.cos(way * 15 + time * 1.7) * 0.022 * slack
      return at.addScaledVector(UP, -0.11 * slack)
    }
    const way = (share - ROPE) / (1 - ROPE)
    const swing = Math.sin(time * 5 + way * 2) * 0.02 * way
    return at.set(hand.x + (Math.sin(way * Math.PI) * 0.055 + swing) * pulled, hand.y + (Math.sin(way * Math.PI * 1.2) * 0.03 - way * way * 0.3) * pulled, hand.z + Math.sin(way * 5) * 0.03 * pulled)
  }
}

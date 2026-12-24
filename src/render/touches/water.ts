import * as THREE from 'three'
import { clamp } from '../../../shared/math.ts'
import { at, merged, rod } from '../oddities/shapes.ts'

const SPOUT = at(0, 0.99, -0.045)
const BASIN = 0.876
const SOAK_SECONDS = 1.2

const colors = { clearWater: 0x7f8f92, rustyWater: 0x24140a, blackWater: 0x050404 } as const
export type Water = keyof typeof colors
export const isWater = (outcome: string): outcome is Water => outcome in colors

function createPuddle() {
  const puddle = new THREE.CircleGeometry(0.075, 28).rotateX(-Math.PI / 2)
  const { position } = puddle.attributes
  for (let i = 1; i < position.count; i++) {
    const angle = Math.atan2(position.getZ(i), position.getX(i))
    const reach = 1 + Math.sin(angle * 2 + 0.6) * 0.14 + Math.sin(angle * 5) * 0.06
    position.setXYZ(i, position.getX(i) * reach, 0, position.getZ(i) * reach)
  }
  return puddle
}

export class Pour {
  readonly root = new THREE.Group()
  private readonly material = new THREE.MeshStandardMaterial({ roughness: 0.12 })
  private readonly jet: THREE.Mesh
  private readonly pool: THREE.Mesh
  private left = 0
  private age = 0

  constructor() {
    const height = SPOUT.y - BASIN
    this.jet = new THREE.Mesh(merged([rod(0xffffff, at(0, 0, 0), at(0.001, -height * 0.5, 0.002), 0.0085, 0.006, 8), rod(0xffffff, at(0.001, -height * 0.5, 0.002), at(0, -height, 0), 0.006, 0.0075, 8)]), this.material)
    this.jet.position.copy(SPOUT)
    this.pool = new THREE.Mesh(createPuddle(), this.material)
    this.pool.position.set(0, BASIN, 0.01)
    this.root.add(this.jet, this.pool)
    this.root.visible = false
  }

  get isRunning() {
    return this.root.visible
  }

  start(water: Water, matrix: THREE.Matrix4, seconds: number) {
    matrix.decompose(this.root.position, this.root.quaternion, this.root.scale)
    this.material.color.set(colors[water])
    this.left = seconds
    this.age = 0
    this.root.visible = true
  }

  clear() {
    this.root.visible = false
  }

  update(dt: number) {
    if (!this.isRunning) return
    this.age += dt
    this.left -= dt
    const flow = clamp(Math.min(this.age / 0.3, this.left / 0.4), 0, 1)
    this.jet.visible = flow > 0
    this.jet.scale.set(flow * (1 + Math.sin(this.age * 37) * 0.08), 1, flow * (1 + Math.sin(this.age * 29) * 0.08))
    const spread = clamp(Math.min(this.age / SOAK_SECONDS, (this.left + SOAK_SECONDS) / SOAK_SECONDS), 0, 1)
    this.pool.scale.set(spread * 1.6, 1, spread * (1.1 + Math.sin(this.age * 11) * 0.03))
    if (this.left < -SOAK_SECONDS) this.clear()
  }
}

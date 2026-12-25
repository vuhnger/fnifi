import * as THREE from 'three'
import { distance } from '../../../../shared/common/math.ts'
import { rooms } from '../../../../shared/map/building.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import { placement } from '../../map/props/props.ts'
import type { Act, Glow } from './act.ts'
import { at, merged, rod, slab } from '../../engine/shapes.ts'

const MACHINE = at(-0.72, 0.92, -0.04)

function coffeeGeometry() {
  const parts = [
    slab(0x191a1b, -0.15, 0, -0.2, 0.15, 0.05, 0.2),
    slab(0x191a1b, -0.15, 0.05, -0.2, 0.15, 0.62, -0.02),
    slab(0x2a2c2d, -0.15, 0.36, -0.02, 0.15, 0.62, 0.16),
    slab(0x6f7273, -0.12, 0.05, 0.0, 0.12, 0.056, 0.18),
    slab(0x6f7273, -0.152, 0.35, -0.02, 0.152, 0.362, 0.163),
    rod(0x55585a, at(-0.03, 0.36, 0.08), at(-0.03, 0.31, 0.08), 0.011),
    rod(0x55585a, at(0.03, 0.36, 0.08), at(0.03, 0.31, 0.08), 0.011),
    rod(0x3a2d22, at(0, 0.62, -0.06), at(0, 0.8, -0.06), 0.075, 0.115, 18),
    rod(0xb9b5a8, at(0, 0.056, 0.08), at(0, 0.145, 0.08), 0.03, 0.04, 16),
  ]
  return merged(parts)
}

export class Coffee implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xffab5e, intensity: 0, distance: 5 }
  private readonly machines: THREE.InstancedMesh
  private readonly homes: THREE.Matrix4[]
  private readonly counters: Prop[]
  private readonly live = new THREE.Group()
  private readonly panel = new THREE.MeshBasicMaterial({ color: 0xff9b48 })
  private readonly streams: THREE.Mesh
  private readonly pool: THREE.Mesh
  private view: OddityView | null = null
  private index = -1

  constructor() {
    this.counters = rooms.flatMap((room) => props.filter((prop) => prop.model === 'kitchenCounter' && prop.room === room.id && prop.floor === room.floor).slice(0, 1))
    this.homes = this.counters.map((prop) => placement(prop).multiply(new THREE.Matrix4().makeTranslation(MACHINE)))
    this.machines = new THREE.InstancedMesh(coffeeGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), this.homes.length)
    this.homes.forEach((home, index) => this.machines.setMatrixAt(index, home))
    this.machines.computeBoundingSphere()
    const blood = new THREE.MeshStandardMaterial({ color: 0x2a0503, roughness: 0.12 })
    this.streams = new THREE.Mesh(merged([rod(0xffffff, at(-0.03, 0.31, 0.08), at(-0.02, 0.1, 0.08), 0.004, 0.003, 6), rod(0xffffff, at(0.03, 0.31, 0.08), at(0.02, 0.1, 0.08), 0.004, 0.003, 6)]), blood)
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(0.16, 28).rotateX(-Math.PI / 2).translate(0, 0.004, 0.24), blood)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.07).translate(0, 0.52, 0.162), this.panel)
    this.live.add(this.streams, this.pool, panel)
    this.live.matrixAutoUpdate = false
    this.live.visible = false
    this.root.add(this.machines, this.live)
  }

  private rest() {
    if (this.index < 0) return
    this.machines.setMatrixAt(this.index, this.homes[this.index])
    this.machines.instanceMatrix.needsUpdate = true
  }

  show(view: OddityView | null) {
    if (view?.id !== this.view?.id) {
      this.rest()
      this.index = view ? this.counters.findIndex((prop) => prop.floor === view.floor && distance(prop, view) < 0.3) : -1
      if (this.index >= 0) this.glow.position.setFromMatrixPosition(this.homes[this.index]).y += 0.75
    }
    this.view = view
    this.live.visible = this.index >= 0
    if (!view) this.glow.intensity = 0
  }

  update(_dt: number, time: number) {
    const { view } = this
    if (!view || this.index < 0) return
    const grinding = view.phase === 'run'
    const pouring = view.phase === 'open'
    const shake = grinding ? 0.004 : 0
    const matrix = this.homes[this.index].clone().multiply(new THREE.Matrix4().makeTranslation(Math.sin(time * 91) * shake, 0, Math.cos(time * 77) * shake))
    this.machines.setMatrixAt(this.index, matrix)
    this.machines.instanceMatrix.needsUpdate = true
    this.live.matrix.copy(matrix)
    this.live.matrixWorldNeedsUpdate = true
    this.streams.visible = pouring
    this.pool.visible = !grinding
    this.pool.scale.setScalar(pouring ? 0.15 + view.progress * 0.85 : 1)
    const power = grinding ? 0.75 + 0.25 * Math.sin(time * 43) : pouring ? 1 : 0.25
    this.panel.color.setRGB(1, 0.52, 0.2).multiplyScalar(power)
    this.glow.intensity = power * 1.6
  }
}

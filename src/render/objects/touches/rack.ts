import * as THREE from 'three'
import { merged, slab } from '../../oddities/pieces/shapes.ts'
import { PlacedEffect } from './placed.ts'

const UNITS = 12
const FALL_SECONDS = 2.4

const createLamps = () => merged(Array.from({ length: 4 }, (_, index) => slab(0xffffff, 0.2 + index * 0.03, 0, 0.516, 0.214 + index * 0.03, 0.012, 0.522)))

export class FailingRack extends PlacedEffect {
  private readonly rows: THREE.Mesh[]

  constructor() {
    super()
    const lamps = createLamps()
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.02, 0.01) })
    this.rows = Array.from({ length: UNITS }, (_, unit) => {
      const row = new THREE.Mesh(lamps, material)
      row.position.y = 0.2 + unit * 0.158
      return row
    })
    this.root.add(...this.rows)
  }

  protected draw(age: number) {
    const lit = Math.floor((age / FALL_SECONDS) * UNITS)
    const isBlinking = lit > UNITS + 2 && Math.sin(age * 9) < -0.2
    this.rows.forEach((row, unit) => (row.visible = UNITS - unit <= lit && !isBlinking))
  }
}

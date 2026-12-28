import * as THREE from 'three'
import { distance } from '../../../../shared/common/math.ts'
import { CELL, MOST_CELLS, ORIGIN, type Layout, type Replica, findCell, findCenter } from '../../../../shared/map/replica.ts'
import { ease } from '../../engine/shapes.ts'

const TEXELS = 8
const STEP = CELL / TEXELS
const WIDTH = MOST_CELLS.columns * TEXELS
const HEIGHT = MOST_CELLS.rows * TEXELS
const REACH = 5.4
const NEAR = 1.7
const ORDERED = 1.5
const TINT = [1, 0.9, 0.68] as const
const HEADROOM = 2

export class LampLight {
  private readonly data = new Uint8Array(WIDTH * HEIGHT * 4).fill(255)
  readonly texture = new THREE.DataTexture(this.data, WIDTH, HEIGHT)

  constructor() {
    this.texture.channel = 1
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter
  }

  static readonly intensity = HEADROOM

  shine(replica: Replica, lit: readonly number[]) {
    const { layout } = replica
    const levels = new Float32Array(WIDTH * HEIGHT)
    layout.cells.forEach((room, cell) => {
      const strength = lit.includes(room) ? ORDERED : Number(layout.lamps[cell])
      if (strength > 0) this.spread(levels, replica, cell, strength)
    })
    levels.forEach((level, index) => TINT.forEach((share, channel) => (this.data[index * 4 + channel] = Math.min(255, (level * share * 255) / HEADROOM))))
    this.texture.needsUpdate = true
  }

  private spread(levels: Float32Array, replica: Replica, cell: number, strength: number) {
    const { layout } = replica
    const lamp = findCenter(layout, cell)
    const reach = Math.ceil(REACH / STEP)
    const [column, row] = [Math.floor((lamp.x - ORIGIN.x) / STEP), Math.floor((lamp.z - ORIGIN.z) / STEP)]
    for (let v = Math.max(0, row - reach); v < Math.min(layout.rows * TEXELS, row + reach); v++) {
      for (let u = Math.max(0, column - reach); u < Math.min(layout.columns * TEXELS, column + reach); u++) {
        const spot = { x: ORIGIN.x + (u + 0.5) * STEP, z: ORIGIN.z + (v + 0.5) * STEP }
        const away = distance(lamp, spot)
        if (away > REACH || !this.sees(replica, layout, cell, lamp, spot)) continue
        levels[v * WIDTH + u] += (strength * ease((REACH - away) / 2)) / (1 + (away / NEAR) ** 2)
      }
    }
  }

  private sees(replica: Replica, layout: Layout, cell: number, lamp: { x: number; z: number }, spot: { x: number; z: number }) {
    return findCell(layout, spot) === cell || replica.clear(lamp, spot)
  }
}

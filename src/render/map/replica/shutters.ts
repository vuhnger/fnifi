import * as THREE from 'three'
import { type Doorway, type Replica, DOORWAY } from '../../../../shared/map/replica.ts'
import { approach } from '../../../../shared/common/math.ts'
import { GROUND, Sheet } from './sheet.ts'
import { LINTEL } from './shell.ts'

const SLATS = 14
const FACE = 0.03
const COLORS = [0x6c706c, 0x4b4e4c]
const FALL_RATE = 11
const QUAD = 4

export class Shutters {
  readonly mesh: THREE.Mesh
  private doorways: readonly Doorway[] = []
  private shares: number[] = []
  private rest: Float32Array = new Float32Array()

  constructor(material: THREE.Material) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
    this.mesh.castShadow = true
  }

  hang(doorways: readonly Doorway[]) {
    const sheet = new Sheet()
    const height = LINTEL / SLATS
    for (const { x, z, alongX } of doorways) {
      for (const side of [-1, 1]) {
        const half = ((alongX ? side : -side) * DOORWAY) / 2
        for (let slat = 0; slat < SLATS; slat++) {
          const y = slat * height
          if (alongX) sheet.quad([x - half, y, z + side * FACE], [half * 2, 0, 0], [0, height, 0], COLORS[slat % 2])
          else sheet.quad([x + side * FACE, y, z - half], [0, 0, half * 2], [0, height, 0], COLORS[slat % 2])
        }
      }
    }
    this.mesh.geometry.dispose()
    this.mesh.geometry = sheet.build()
    this.rest = Float32Array.from(this.mesh.geometry.attributes.position.array)
    this.doorways = doorways
    this.shares = doorways.map(() => 0)
    this.shares.forEach((_, index) => this.lower(index, 0))
  }

  update(dt: number, replica: Replica) {
    this.doorways.forEach((doorway, index) => {
      const wanted = Number(replica.isShut(doorway))
      const share = this.shares[index]
      if (share === wanted) return
      const next = share + (wanted - share) * approach(dt, FALL_RATE)
      this.lower(index, Math.abs(next - wanted) < 0.01 ? wanted : next)
    })
  }

  private lower(index: number, share: number) {
    const { position } = this.mesh.geometry.attributes
    const count = SLATS * 2 * QUAD
    this.shares[index] = share
    for (let vertex = index * count; vertex < (index + 1) * count; vertex++) position.setY(vertex, GROUND + LINTEL - (GROUND + LINTEL - this.rest[vertex * 3 + 1]) * share)
    position.needsUpdate = true
  }
}

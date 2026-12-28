import * as THREE from 'three'
import { CELL, MOST_CELLS, ORIGIN } from '../../../../shared/map/replica.ts'
import { REPLICA_FLOOR } from '../../../../shared/map/terminals.ts'
import { getFloorLevel } from '../../engine/shapes.ts'

const TEXTURE_METRES = 2.2
const OFF_WALL = 0.25
export const GROUND = getFloorLevel(REPLICA_FLOOR)

const across = new THREE.Vector3()
const up = new THREE.Vector3()
const normal = new THREE.Vector3()
const paint = new THREE.Color()

export type Corner = readonly [x: number, y: number, z: number]
type Area = { u: number; v: number; width: number; height: number }

export const planPoint = (x: number, z: number) => [(x - ORIGIN.x) / (MOST_CELLS.columns * CELL), (z - ORIGIN.z) / (MOST_CELLS.rows * CELL)] as const

export class Sheet {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  private readonly plan: number[] = []
  private readonly indices: number[] = []

  quad(origin: Corner, right: Corner, rise: Corner, color: number, area?: Area) {
    const first = this.positions.length / 3
    const [width, height] = [across.set(...right).length(), up.set(...rise).length()]
    normal.crossVectors(across, up).normalize()
    paint.set(color)
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const [x, y, z] = [0, 1, 2].map((axis) => origin[axis] + right[axis] * u + rise[axis] * v)
      this.positions.push(x, y + GROUND, z)
      this.normals.push(...normal)
      this.colors.push(paint.r, paint.g, paint.b)
      if (area) this.uvs.push(area.u + u * area.width, area.v + v * area.height)
      else this.uvs.push((u * width + origin[0] + origin[2]) / TEXTURE_METRES, (v * height + origin[1]) / TEXTURE_METRES)
      this.plan.push(...planPoint(x + normal.x * OFF_WALL, z + normal.z * OFF_WALL))
    }
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
    return first
  }

  build() {
    const geometry = new THREE.BufferGeometry()
    for (const [name, values, size] of [['position', this.positions, 3], ['normal', this.normals, 3], ['color', this.colors, 3], ['uv', this.uvs, 2], ['uv1', this.plan, 2]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
    return geometry.setIndex(this.indices)
  }
}

import * as THREE from 'three'
import type { Rect } from '../../../../shared/map/building.ts'
import { createGeometry } from '../../engine/geometry.ts'

const CELL = 0.035
const STEEPNESS = 2.1
const THICKNESS = 0.014

function restOn(bodies: THREE.BufferGeometry[], { x0, z0 }: Rect, columns: number, rows: number, floorY: number) {
  const heights = new Float32Array(columns * rows)
  for (const { attributes: { position } } of bodies) {
    for (let i = 0; i < position.count; i++) {
      const column = Math.round((position.getX(i) - x0) / CELL)
      const row = Math.round((position.getZ(i) - z0) / CELL)
      if (column < 0 || row < 0 || column >= columns || row >= rows) continue
      heights[row * columns + column] = Math.max(heights[row * columns + column]!, position.getY(i) - floorY)
    }
  }
  return heights
}

function hang(heights: Float32Array, columns: number, rows: number) {
  const drop = CELL * STEEPNESS
  const lift = (at: number, column: number, row: number, step: number) => {
    if (column + step >= 0 && column + step < columns) heights[at] = Math.max(heights[at]!, heights[at + step]! - drop)
    if (row + step >= 0 && row + step < rows) heights[at] = Math.max(heights[at]!, heights[at + step * columns]! - drop)
  }
  for (let at = 0; at < heights.length; at++) lift(at, at % columns, Math.floor(at / columns), -1)
  for (let at = heights.length - 1; at >= 0; at--) lift(at, at % columns, Math.floor(at / columns), 1)
}

function smooth(heights: Float32Array, columns: number) {
  return heights.map((height, at) => (height * 2 + (heights[at - 1] ?? 0) + (heights[at + 1] ?? 0) + (heights[at - columns] ?? 0) + (heights[at + columns] ?? 0)) / 6)
}

const foldAt = (x: number, z: number) => Math.abs(Math.sin(x * 23 + Math.sin(z * 7) * 2.2)) * 0.5 + Math.abs(Math.sin(z * 17 + x * 9 + Math.sin(x * 11))) * 0.5

export function drapeSheet(bodies: THREE.BufferGeometry[], rect: Rect, floorY: number) {
  const columns = Math.round((rect.x1 - rect.x0) / CELL) + 1
  const rows = Math.round((rect.z1 - rect.z0) / CELL) + 1
  const resting = restOn(bodies, rect, columns, rows, floorY)
  hang(resting, columns, rows)
  const heights = smooth(smooth(resting, columns), columns)
  const [positions, uvs, indices]: number[][] = [[], [], []]
  heights.forEach((height, at) => {
    const [column, row] = [at % columns, Math.floor(at / columns)]
    const [x, z] = [rect.x0 + column * CELL, rect.z0 + row * CELL]
    const sway = 0.03 * Math.sin(x * 13 + z * 19)
    positions.push(x + sway, floorY + THICKNESS + height + foldAt(x, z) * 0.028, z + sway)
    uvs.push(column / (columns - 1), row / (rows - 1))
    if (column + 1 < columns && row + 1 < rows) indices.push(at, at + columns, at + 1, at + 1, at + columns, at + columns + 1)
  })
  const geometry = createGeometry({ positions, normals: positions.map(() => 0), uvs, indices })
  geometry.computeVertexNormals()
  return geometry
}

import * as THREE from 'three'
import type { Part } from './geometry.ts'

const point = new THREE.Vector3()

export function weld(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, grid: number) {
  const corners = new Map<string, number>()
  return Array.from({ length: position.count }, (_, vertex) => {
    const key = point.fromBufferAttribute(position, vertex).divideScalar(grid).round().toArray().join()
    if (!corners.has(key)) corners.set(key, vertex)
    return corners.get(key)!
  })
}

export function dropFlat(index: THREE.BufferAttribute, cornerOf: readonly number[]) {
  const kept: number[] = []
  for (let first = 0; first < index.count; first += 3) {
    const triangle = [index.getX(first), index.getX(first + 1), index.getX(first + 2)]
    if (new Set(triangle.map((vertex) => cornerOf[vertex])).size === 3) kept.push(...triangle)
  }
  return kept
}

export const pointsAt = (position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, cornerOf: readonly number[]) =>
  new THREE.Float32BufferAttribute(cornerOf.flatMap((corner) => point.fromBufferAttribute(position, corner).toArray()), 3)

export function thin({ geometry, material, matrix }: Part, grid: number): Part {
  const stored = geometry.attributes.position!
  const points = Array.from({ length: stored.count }, (_, vertex) => point.fromBufferAttribute(stored, vertex).toArray()).flat()
  const placed = geometry.clone().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).applyMatrix4(matrix)
  const position = placed.attributes.position!
  const cornerOf = weld(position, grid)
  placed.setAttribute('position', pointsAt(position, cornerOf)).setIndex(dropFlat(placed.index!, cornerOf))
  return { geometry: placed, material, matrix: new THREE.Matrix4() }
}

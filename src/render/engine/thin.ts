import * as THREE from 'three'
import type { Part } from './geometry.ts'

export function thin({ geometry, material, matrix }: Part, grid: number): Part {
  const point = new THREE.Vector3()
  const stored = geometry.attributes.position!
  const points = Array.from({ length: stored.count }, (_, vertex) => point.fromBufferAttribute(stored, vertex).toArray()).flat()
  const placed = geometry.clone().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).applyMatrix4(matrix)
  const { position } = placed.attributes
  const corners = new Map<string, number>()
  const cornerOf = Array.from({ length: position!.count }, (_, vertex) => {
    const key = point.fromBufferAttribute(position!, vertex).divideScalar(grid).round().toArray().join()
    if (!corners.has(key)) corners.set(key, vertex)
    return corners.get(key)!
  })
  const index = placed.index!
  const kept: number[] = []
  for (let first = 0; first < index.count; first += 3) {
    const triangle = [index.getX(first), index.getX(first + 1), index.getX(first + 2)]
    if (new Set(triangle.map((vertex) => cornerOf[vertex])).size === 3) kept.push(...triangle)
  }
  const moved = cornerOf.flatMap((corner) => point.fromBufferAttribute(position!, corner).toArray())
  placed.setAttribute('position', new THREE.Float32BufferAttribute(moved, 3)).setIndex(kept)
  return { geometry: placed, material, matrix: new THREE.Matrix4() }
}

import * as THREE from 'three'

export type SurfaceData = { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }

export const UP = new THREE.Vector3(0, 1, 0)

export function createGeometry({ positions, normals, uvs, indices }: SurfaceData) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

export function createParticles(count: number, material: THREE.ShaderMaterial) {
  const seeds = Float32Array.from({ length: count * 3 }, Math.random)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return points
}

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { createGeometry, type Part, type SurfaceData } from '../engine/geometry.ts'

export type Torso = { shoulder: number; front: number; back: number; width: number }

const CORNERS = [[-1, 1], [1, 1], [1, -1], [-1, -1]]

export function createStrap(points: THREE.Vector3[], middle: THREE.Vector3, width: number, thickness: number) {
  const curve = new THREE.CatmullRomCurve3(points)
  const data: SurfaceData = { positions: [], normals: [], uvs: [], indices: [] }
  const steps = 28
  for (let i = 0; i <= steps; i++) {
    const at = curve.getPointAt(i / steps)
    const out = at.clone().sub(middle).normalize()
    const across = curve.getTangentAt(i / steps).cross(out).normalize()
    CORNERS.forEach(([side, up], j) => {
      data.positions.push(...at.clone().addScaledVector(across, (side * width) / 2).addScaledVector(out, (up * thickness) / 2))
      data.normals.push(0, 0, 0)
      data.uvs.push(j / 4, i)
      const [a, b] = [i * 4 + j, i * 4 + ((j + 1) % 4)]
      if (i < steps) data.indices.push(a, a + 4, b, b, a + 4, b + 4)
    })
  }
  const geometry = createGeometry(data).toNonIndexed()
  geometry.computeVertexNormals()
  return geometry
}

export function createBackpack({ shoulder, front, back, width }: Torso): Part[] {
  const cloth = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.92, side: THREE.DoubleSide })
  const trim = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.7 })
  const parts: Part[] = []
  const add = (material: THREE.Material, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0) => parts.push({ material, geometry, matrix: new THREE.Matrix4().makeTranslation(x, y, z) })
  const y = shoulder - 0.23
  add(cloth, new RoundedBoxGeometry(0.29, 0.45, 0.14, 4, 0.06), 0, y, back - 0.075)
  add(cloth, new RoundedBoxGeometry(0.235, 0.2, 0.06, 3, 0.026), 0, y - 0.09, back - 0.155)
  add(trim, new RoundedBoxGeometry(0.2, 0.007, 0.006, 1, 0.002), 0, y - 0.012, back - 0.183)
  add(trim, new RoundedBoxGeometry(0.24, 0.007, 0.006, 1, 0.002), 0, y + 0.09, back - 0.146)
  add(cloth, new THREE.TorusGeometry(0.032, 0.007, 6, 16, Math.PI), 0, y + 0.215, back - 0.05)
  const middle = new THREE.Vector3(0, shoulder - 0.18, (front + back) / 2)
  for (const side of [-1, 1]) {
    const path = [
      [0.07, shoulder - 0.06, back - 0.02], [0.095, shoulder + 0.012, back * 0.45], [0.105, shoulder - 0.02, front * 0.55],
      [0.115, shoulder - 0.13, front + 0.008], [width - 0.015, shoulder - 0.27, front * 0.75], [width + 0.008, shoulder - 0.36, 0], [0.12, shoulder - 0.41, back - 0.01],
    ].map(([x, height, z]) => new THREE.Vector3(side * x, height, z))
    add(cloth, createStrap(path, middle, 0.05, 0.011))
  }
  return parts
}

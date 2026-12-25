import * as THREE from 'three'
import { mergeGeometries } from '../engine/geometry.ts'
import { type Torso, createStrap } from './backpack.ts'

export function createSweater({ shoulder, front, back, width }: Torso) {
  const middle = new THREE.Vector3(0, shoulder - 0.15, (front + back) / 2)
  const sleeves = [-1, 1].map((side) => {
    const path = [
      [0, shoulder - 0.05, back - 0.025], [0.1, shoulder + 0.01, back * 0.55], [width - 0.02, shoulder - 0.005, 0], [0.1, shoulder - 0.07, front + 0.02],
      [0.015, shoulder - 0.14, front + 0.04], [-0.02, shoulder - 0.17, front + 0.045], [-0.03, shoulder - 0.3, front + 0.03],
    ].map(([x, y, z]) => new THREE.Vector3(side * x, y, z))
    return { geometry: createStrap(path, middle, 0.085, 0.03), matrix: new THREE.Matrix4() }
  })
  return mergeGeometries(sleeves)
}

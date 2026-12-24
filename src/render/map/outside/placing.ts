import * as THREE from 'three'
import { bounds } from '../../../../shared/map/building.ts'
import { clamp } from '../../../../shared/common/math.ts'
import { at } from '../../oddities/pieces/shapes.ts'
import { type Spot, groundHeight } from './site.ts'

export const distanceTo = ([x, z]: Spot) => Math.hypot(x - clamp(x, bounds.x0, bounds.x1), z - clamp(z, bounds.z0, bounds.z1))

export const standing = ([x, z]: Spot, yaw: number, size = 1) =>
  new THREE.Matrix4().compose(at(x, groundHeight(z), z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(size, size, size))

export function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, places: THREE.Matrix4[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length)
  places.forEach((place, index) => mesh.setMatrixAt(index, place))
  mesh.computeBoundingSphere()
  return mesh
}

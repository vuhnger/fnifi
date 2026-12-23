import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../shared/building.ts'
import { type Prop, type PropModel, props } from '../../shared/furniture.ts'
import { chunkOf } from './batch.ts'
import type { Part } from './models.ts'

const UP = new THREE.Vector3(0, 1, 0)
const SMALL = new Set<PropModel>(['extinguisher', 'camera', 'clock', 'projector', 'monitor', 'books', 'whiteboard', 'screen'])

export const placement = (prop: Pick<Prop, 'floor' | 'x' | 'y' | 'z' | 'yaw'>) =>
  new THREE.Matrix4().compose(new THREE.Vector3(prop.x, prop.floor * FLOOR_HEIGHT + prop.y, prop.z), new THREE.Quaternion().setFromAxisAngle(UP, prop.yaw), new THREE.Vector3(1, 1, 1))

export function buildProps(parts: Record<PropModel, Part[]>) {
  const groups = new Map<string, Prop[]>()
  for (const prop of props) {
    const key = `${prop.model}|${chunkOf(prop.floor, prop.x)}`
    const group = groups.get(key)
    if (group) group.push(prop)
    else groups.set(key, [prop])
  }
  const meshes: { mesh: THREE.InstancedMesh; chunk: string }[] = []
  const matrix = new THREE.Matrix4()
  for (const [key, members] of groups) {
    const [model, chunk] = key.split('|') as [PropModel, string]
    for (const part of parts[model]) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, members.length)
      members.forEach((prop, index) => mesh.setMatrixAt(index, matrix.multiplyMatrices(placement(prop), part.matrix)))
      mesh.matrixAutoUpdate = false
      mesh.castShadow = !SMALL.has(model)
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      meshes.push({ mesh, chunk })
    }
  }
  return meshes
}

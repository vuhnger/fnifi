import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../shared/building.ts'
import { type Prop, type PropModel, props } from '../../shared/furniture.ts'
import type { Part } from './models.ts'

export const PROP_CHUNK = 12
const MERGE_LIMIT = 1500
const UP = new THREE.Vector3(0, 1, 0)
const SMALL = new Set<PropModel>(['extinguisher', 'camera', 'clock', 'projector', 'monitor', 'books', 'whiteboard', 'screen'])

export const placement = (prop: Pick<Prop, 'floor' | 'x' | 'y' | 'z' | 'yaw'>) =>
  new THREE.Matrix4().compose(new THREE.Vector3(prop.x, prop.floor * FLOOR_HEIGHT + prop.y, prop.z), new THREE.Quaternion().setFromAxisAngle(UP, prop.yaw), new THREE.Vector3(1, 1, 1))

type Pile = { material: THREE.Material; chunk: string; shadow: boolean; positions: number[]; normals: number[]; uvs: number[]; indices: number[] }

function heap(pile: Pile, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const { position, normal, uv } = geometry.attributes
  const turn = new THREE.Matrix3().getNormalMatrix(matrix)
  const point = new THREE.Vector3()
  const first = pile.positions.length / 3
  for (let i = 0; i < position.count; i++) {
    pile.positions.push(...point.fromBufferAttribute(position, i).applyMatrix4(matrix))
    pile.normals.push(...point.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize())
    pile.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0)
  }
  const count = geometry.index?.count ?? position.count
  for (let i = 0; i < count; i++) pile.indices.push(first + (geometry.index ? geometry.index.getX(i) : i))
}

export function buildProps(parts: Record<PropModel, Part[]>) {
  const groups = new Map<string, Prop[]>()
  for (const prop of props) {
    const key = `${prop.model}|${prop.floor}:${Math.floor(prop.x / PROP_CHUNK)}`
    const group = groups.get(key)
    if (group) group.push(prop)
    else groups.set(key, [prop])
  }
  const meshes: { mesh: THREE.Mesh; chunk: string }[] = []
  const piles = new Map<string, Pile>()
  const matrix = new THREE.Matrix4()
  const add = (mesh: THREE.Mesh, chunk: string, shadow: boolean) => {
    mesh.matrixAutoUpdate = false
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    meshes.push({ mesh, chunk })
  }
  for (const [key, members] of groups) {
    const [model, chunk] = key.split('|') as [PropModel, string]
    const shadow = !SMALL.has(model)
    for (const part of parts[model]) {
      if (part.geometry.attributes.position.count > MERGE_LIMIT) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, members.length)
        members.forEach((prop, index) => mesh.setMatrixAt(index, matrix.multiplyMatrices(placement(prop), part.matrix)))
        mesh.computeBoundingSphere()
        add(mesh, chunk, shadow)
        continue
      }
      const name = `${part.material.uuid}|${chunk}|${shadow}`
      let pile = piles.get(name)
      if (!pile) piles.set(name, (pile = { material: part.material, chunk, shadow, positions: [], normals: [], uvs: [], indices: [] }))
      for (const prop of members) heap(pile, part.geometry, matrix.multiplyMatrices(placement(prop), part.matrix))
    }
  }
  for (const { material, chunk, shadow, positions, normals, uvs, indices } of piles.values()) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    add(new THREE.Mesh(geometry, material), chunk, shadow)
  }
  return meshes
}

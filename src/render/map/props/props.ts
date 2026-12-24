import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { type Prop, type PropModel, props } from '../../../../shared/map/furniture/furniture.ts'
import { createShadowGeometry, mergeByMaterial, mergeGeometries, type Part, UP } from '../../engine/geometry.ts'
import type { Scenery } from '../scenery.ts'

const SHADOWLESS = new Set<PropModel>(['extinguisher', 'camera', 'clock', 'projector', 'monitor', 'books', 'whiteboard', 'screen', 'floorDrain', 'extractorHood', 'wallShelf', 'pot', 'phone', 'handDryer'])
const THIN = new Set<PropModel>(['plant', 'bush', 'shellChair', 'redChair', 'column', 'post', 'panRail'])

export const placement = (prop: Pick<Prop, 'floor' | 'x' | 'y' | 'z' | 'yaw'>) =>
  new THREE.Matrix4().compose(new THREE.Vector3(prop.x, prop.floor * FLOOR_HEIGHT + prop.y, prop.z), new THREE.Quaternion().setFromAxisAngle(UP, prop.yaw), new THREE.Vector3(1, 1, 1))

function createModel(model: PropModel, parts: Part[]) {
  const surfaces = mergeByMaterial(parts)
  if (SHADOWLESS.has(model) || !parts.length) return { surfaces, shadow: null }
  const isThin = THIN.has(model)
  return { surfaces, shadow: createShadowGeometry(mergeGeometries(parts), isThin ? 0.01 : 0.03, isThin) }
}

export function addProps(scenery: Scenery, parts: Record<PropModel, Part[]>) {
  for (const [model, members] of Map.groupBy(props, (prop) => prop.model)) {
    const { surfaces, shadow } = createModel(model, parts[model])
    for (const prop of members) {
      const matrix = placement(prop)
      for (const { geometry, material } of surfaces) scenery.add(geometry, material, matrix, { floor: prop.floor, kind: 'detail', receivesShadow: true })
      if (shadow) scenery.addShadow(shadow, matrix, prop.floor)
    }
  }
}

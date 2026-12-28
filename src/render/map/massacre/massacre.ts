import * as THREE from 'three'
import { FLOOR_HEIGHT, type Rect } from '../../../../shared/map/building.ts'
import { shroud } from '../decor/art.ts'
import type { Cast } from '../../characters/character.ts'
import { type CorpsePart, Morgue } from '../../characters/corpse.ts'
import { createShadowGeometry, IN_PLACE } from '../../engine/geometry.ts'
import type { Scenery } from '../scenery.ts'
import { drapeSheet } from './sheet.ts'
import { VICTIM_FLOOR, victims } from './victims.ts'

const SHADOW_TOLERANCE = 0.05

function uncover(geometry: THREE.BufferGeometry, { x0, z0, x1, z1 }: Rect) {
  const { position } = geometry.attributes
  const { array } = geometry.index!
  const isHidden = (i: number) => position.getX(i) > x0 && position.getX(i) < x1 && position.getZ(i) > z0 && position.getZ(i) < z1
  const indices: number[] = []
  for (let i = 0; i < array.length; i += 3) {
    const corners = [array[i]!, array[i + 1]!, array[i + 2]!]
    if (!corners.every(isHidden)) indices.push(...corners)
  }
  geometry.setIndex(indices)
}

function createCover(sheet: Rect, parts: CorpsePart[], material: THREE.MeshStandardMaterial): CorpsePart {
  const cloth = drapeSheet(parts.map(({ geometry }) => geometry), sheet, VICTIM_FLOOR * FLOOR_HEIGHT)
  for (const { geometry } of parts) uncover(geometry, sheet)
  return { geometry: cloth, material }
}

export function addMassacre(scenery: Scenery, cast: Cast) {
  const morgue = new Morgue(cast)
  const linen = new THREE.MeshStandardMaterial({ map: shroud(), roughness: 0.92 })
  victims.forEach(({ character, pose, x, z, yaw, sheet }, index) => {
    const parts = morgue.layOut(character, pose, new THREE.Vector3(x, VICTIM_FLOOR * FLOOR_HEIGHT, z), yaw, index + 1)
    const visible = sheet ? [...parts, createCover(sheet, parts, linen)] : parts
    for (const { geometry, material } of visible.filter((part) => part.geometry.index!.count > 0)) {
      scenery.add(geometry, material, IN_PLACE, { floor: VICTIM_FLOOR, kind: 'detail', receivesShadow: true })
      scenery.addShadow(createShadowGeometry(geometry, SHADOW_TOLERANCE), IN_PLACE, VICTIM_FLOOR)
    }
  })
}

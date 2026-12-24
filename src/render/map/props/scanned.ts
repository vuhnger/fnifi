import * as THREE from 'three'
import type { PropModel } from '../../../../shared/map/furniture/furniture.ts'
import type { Assets, ModelName } from '../../engine/assets.ts'
import type { Part } from '../../engine/geometry.ts'
import { thin } from '../../engine/thin.ts'

type Scan = { name: ModelName; scale?: [number, number, number]; grid?: number }

const GRID = 0.012

const scans = {
  chair: { name: 'SchoolChair_01', grid: 0.022 },
  diningChair: { name: 'dining_chair_02', grid: 0.022 },
  roundTable: { name: 'round_wooden_table_01', scale: [0.76, 0.76, 0.76] },
  sofa: { name: 'sofa_02' },
  longSofa: { name: 'sofa_03' },
  armChair: { name: 'modern_arm_chair_01' },
  coffeeTable: { name: 'modern_coffee_table_01' },
  plant: { name: 'potted_plant_01' },
  bush: { name: 'potted_plant_02', grid: 0.025 },
  trashbag: { name: 'trashbag' },
  box: { name: 'cardboard_box_01', grid: 0.025 },
  extinguisher: { name: 'korean_fire_extinguisher_01' },
  camera: { name: 'security_camera_01' },
  clock: { name: 'wall_clock', grid: 0.02 },
  bookshelf: { name: 'wooden_bookshelf_worn', scale: [1.42, 1, 1] },
  books: { name: 'book_encyclopedia_set_01' },
  cabinet: { name: 'drawer_cabinet' },
  officeDesk: { name: 'metal_office_desk' },
} satisfies Partial<Record<PropModel, Scan>>

function scannedParts(assets: Assets, { name, scale = [1, 1, 1], grid = GRID }: Scan) {
  const fit = new THREE.Matrix4().makeScale(...scale)
  const source = assets.models[name]
  source.updateMatrixWorld(true)
  const parts: Part[] = []
  source.traverse((object) => {
    if (object instanceof THREE.Mesh) parts.push(thin({ geometry: object.geometry, material: object.material, matrix: fit.clone().multiply(object.matrixWorld) }, grid))
  })
  return parts
}

export const createScannedParts = (assets: Assets) =>
  Object.fromEntries(Object.entries(scans).map(([model, scan]) => [model, scannedParts(assets, scan)])) as Record<keyof typeof scans, Part[]>

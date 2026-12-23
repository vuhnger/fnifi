import * as THREE from 'three'
import type { PropModel } from '../../shared/furniture.ts'
import type { Assets, ModelName } from './assets.ts'
import { Batch } from './batch.ts'

export type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }

type Paint = 'oak' | 'laminate' | 'white' | 'dark' | 'steel' | 'enamel' | 'fabric' | 'plaid' | 'bedding' | 'dead' | 'counter'

const scanned: Partial<Record<PropModel, { name: ModelName; scale?: [number, number, number]; turn?: number }>> = {
  chair: { name: 'SchoolChair_01' },
  diningChair: { name: 'dining_chair_02' },
  roundTable: { name: 'round_wooden_table_01', scale: [0.76, 0.76, 0.76] },
  sofa: { name: 'sofa_02' },
  longSofa: { name: 'sofa_03' },
  armChair: { name: 'modern_arm_chair_01' },
  coffeeTable: { name: 'modern_coffee_table_01' },
  plant: { name: 'potted_plant_01' },
  bush: { name: 'potted_plant_02' },
  trashbag: { name: 'trashbag' },
  box: { name: 'cardboard_box_01' },
  extinguisher: { name: 'korean_fire_extinguisher_01' },
  camera: { name: 'security_camera_01' },
  clock: { name: 'wall_clock' },
  bookshelf: { name: 'wooden_bookshelf_worn', scale: [1.42, 1, 1] },
  books: { name: 'book_encyclopedia_set_01' },
  cabinet: { name: 'drawer_cabinet' },
  officeDesk: { name: 'metal_office_desk' },
}

function vents(count: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = '#6f7f86'
  context.fillRect(0, 0, 128, 256)
  let state = 11
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 500; i++) {
    context.fillStyle = `rgba(${random() > 0.5 ? '30,24,18' : '150,160,165'},${random() * 0.14})`
    context.fillRect(random() * 128, random() * 256, 1 + random() * 14, 1 + random() * 2)
  }
  context.fillStyle = '#14181a'
  for (let i = 0; i < count; i++) for (const top of [24, 206]) context.fillRect(34, top + i * 6, 60, 2.4)
  context.strokeStyle = 'rgba(10,12,13,0.85)'
  context.lineWidth = 2
  context.strokeRect(3, 3, 122, 250)
  context.fillStyle = '#c3c8c9'
  context.fillRect(106, 122, 8, 18)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function createParts(assets: Assets): Record<PropModel, Part[]> {
  const { map, normalMap, armMap } = assets.surfaces.oak_veneer_01
  const carpet = assets.surfaces.dirty_carpet
  const plain = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const cloth = (color: number) => new THREE.MeshStandardMaterial({ map: carpet.map, normalMap: carpet.normalMap, color, roughness: 1 })
  const paints: Record<Paint, THREE.Material> = {
    oak: new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap, color: 0xc0a078 }),
    laminate: plain(0xb4b1a6, 0.42),
    white: plain(0xd4d5d0, 0.22),
    dark: plain(0x17191b, 0.42),
    steel: plain(0x8d9295, 0.34, 0.9),
    enamel: new THREE.MeshStandardMaterial({ map: vents(5), roughness: 0.5, metalness: 0.35 }),
    fabric: cloth(0xa44a3a),
    plaid: cloth(0x7a7258),
    bedding: cloth(0xb5a68a),
    dead: plain(0x050607, 0.12),
    counter: plain(0x3a3d3e, 0.3, 0.2),
  }
  const batch = new Batch<Paint>((paint) => (paint === 'oak' ? 1.6 : paint === 'enamel' ? 1 : 0.8))
  const box = (model: PropModel, paint: Paint, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => batch.box(paint, model, x0, y0, z0, x1, y1, z1)

  box('seminarTable', 'laminate', -0.8, 0.712, -0.35, 0.8, 0.735, 0.35)
  box('seminarTable', 'oak', -0.802, 0.71, -0.352, 0.802, 0.734, -0.349)
  for (const x of [-0.7, 0.7]) {
    box('seminarTable', 'steel', x - 0.025, 0.02, -0.02, x + 0.025, 0.7, 0.02)
    box('seminarTable', 'steel', x - 0.03, 0, -0.32, x + 0.03, 0.025, 0.32)
    box('seminarTable', 'steel', x - 0.03, 0.69, -0.3, x + 0.03, 0.712, 0.3)
  }
  box('seminarTable', 'steel', -0.7, 0.62, -0.015, 0.7, 0.66, 0.015)

  box('locker', 'dark', -0.3, 0, -0.25, 0.3, 0.08, 0.24)
  box('locker', 'counter', -0.31, 0.08, -0.275, 0.31, 2.02, 0.255)
  batch.quad('enamel', 'locker', [-0.3, 0.09, 0.27], [0.3, 0.09, 0.27], [0.3, 2.01, 0.27], [-0.3, 2.01, 0.27], [0, 0, 1, 1])
  box('locker', 'steel', 0.2, 0.98, 0.268, 0.235, 1.12, 0.29)

  box('machine', 'dark', -0.5, 0, -0.4, 0.5, 0.1, 0.36)
  box('machine', 'white', -0.5, 0.1, -0.4, 0.5, 1.95, 0.38)

  box('whiteboard', 'steel', -1.5, 0, -0.015, 1.5, 1.2, 0.012)
  box('whiteboard', 'white', -1.48, 0.02, 0.012, 1.48, 1.18, 0.016)
  box('whiteboard', 'steel', -0.6, -0.015, 0, 0.6, 0.005, 0.07)

  box('projector', 'white', -0.2, 0, -0.17, 0.2, 0.12, 0.17)
  box('projector', 'dead', 0.05, 0.03, -0.175, 0.14, 0.1, -0.168)
  box('projector', 'steel', -0.02, 0.12, -0.02, 0.02, 0.45, 0.02)

  box('screen', 'white', -1.7, 0, -0.004, 1.7, 1.95, 0.004)
  box('screen', 'dark', -1.75, 1.95, -0.05, 1.75, 2.05, 0.05)
  box('screen', 'dark', -1.7, -0.02, -0.012, 1.7, 0.01, 0.012)

  box('monitor', 'dark', -0.28, 0.12, -0.02, 0.28, 0.46, 0.02)
  box('monitor', 'dead', -0.265, 0.135, -0.023, 0.265, 0.45, -0.018)
  box('monitor', 'dark', -0.03, 0.01, 0.01, 0.03, 0.26, 0.04)
  box('monitor', 'dark', -0.12, 0, -0.08, 0.12, 0.012, 0.1)
  box('monitor', 'dark', -0.22, 0, -0.36, 0.22, 0.02, -0.22)

  box('printer', 'white', -0.37, 0.05, -0.34, 0.37, 0.72, 0.34)
  box('printer', 'dark', -0.37, 0.72, -0.34, 0.37, 0.82, 0.3)
  box('printer', 'white', -0.37, 0.82, -0.34, 0.37, 1, 0.34)
  box('printer', 'white', -0.36, 1, -0.32, 0.36, 1.12, 0.24)
  box('printer', 'dead', 0.05, 1.0, 0.26, 0.32, 1.05, 0.42)
  for (const y of [0.24, 0.42, 0.6]) box('printer', 'dark', -0.35, y, 0.335, 0.35, y + 0.012, 0.345)

  box('kitchenCounter', 'dark', -1.18, 0, -0.3, 1.18, 0.1, 0.26)
  box('kitchenCounter', 'laminate', -1.2, 0.1, -0.325, 1.2, 0.88, 0.3)
  box('kitchenCounter', 'counter', -1.21, 0.88, -0.325, 1.21, 0.92, 0.325)
  for (const x of [-1.2, -0.6, 0, 0.6]) {
    box('kitchenCounter', 'dark', x - 0.003, 0.12, 0.297, x + 0.003, 0.87, 0.302)
    box('kitchenCounter', 'steel', x + 0.2, 0.8, 0.3, x + 0.4, 0.815, 0.325)
  }

  box('servingCounter', 'dark', -1.18, 0, -0.36, 1.18, 0.1, 0.36)
  box('servingCounter', 'steel', -1.2, 0.1, -0.4, 1.2, 1.01, 0.4)
  box('servingCounter', 'counter', -1.22, 1.01, -0.42, 1.22, 1.05, 0.42)

  box('fridge', 'steel', -0.37, 0.06, -0.35, 0.37, 2, 0.31)
  box('fridge', 'steel', -0.365, 0.1, 0.315, 0.365, 1.98, 0.35)
  box('fridge', 'dark', 0.25, 0.8, 0.35, 0.28, 1.4, 0.39)

  for (let seat = 0; seat < 5; seat++) {
    const x = -1.28 + seat * 0.64
    box('seatRow', 'fabric', x - 0.26, 0.4, -0.3, x + 0.26, 0.48, 0.16)
    batch.quad('fabric', 'seatRow', [x + 0.26, 0.45, 0.14], [x - 0.26, 0.45, 0.14], [x - 0.26, 0.9, 0.27], [x + 0.26, 0.9, 0.27])
    batch.quad('oak', 'seatRow', [x - 0.26, 0.38, 0.19], [x + 0.26, 0.38, 0.19], [x + 0.26, 0.9, 0.31], [x - 0.26, 0.9, 0.31])
    batch.quad('fabric', 'seatRow', [x - 0.26, 0.9, 0.31], [x + 0.26, 0.9, 0.31], [x + 0.26, 0.9, 0.27], [x - 0.26, 0.9, 0.27])
    batch.quad('oak', 'seatRow', [x + 0.26, 0.38, 0.19], [x + 0.26, 0.45, 0.14], [x + 0.26, 0.9, 0.27], [x + 0.26, 0.9, 0.31])
    batch.quad('oak', 'seatRow', [x - 0.26, 0.45, 0.14], [x - 0.26, 0.38, 0.19], [x - 0.26, 0.9, 0.31], [x - 0.26, 0.9, 0.27])
  }
  for (let arm = 0; arm <= 5; arm++) {
    const x = -1.6 + arm * 0.64
    box('seatRow', 'dark', x - 0.02, 0, -0.1, x + 0.02, 0.6, 0.06)
    box('seatRow', 'oak', x - 0.03, 0.6, -0.26, x + 0.03, 0.63, 0.12)
  }

  box('mattress', 'plaid', -0.45, 0, -1, 0.45, 0.13, 1)
  box('mattress', 'bedding', -0.47, 0.03, -0.35, 0.46, 0.17, 0.98)
  box('mattress', 'bedding', -0.3, 0.13, -0.92, 0.28, 0.24, -0.55)

  box('receptionDesk', 'oak', -1.3, 0, 0.32, 1.3, 1.0, 0.38)
  box('receptionDesk', 'counter', -1.34, 1.0, 0.1, 1.34, 1.05, 0.42)
  box('receptionDesk', 'laminate', -1.3, 0.72, -0.4, 1.3, 0.75, 0.32)
  for (const x of [-1.3, 1.26]) box('receptionDesk', 'oak', x, 0, -0.4, x + 0.04, 1.0, 0.32)

  for (const top of [0.02, 0.86]) box('bin', 'steel', -0.225, top, -0.225, 0.225, top + 0.04, 0.225)
  box('bin', 'counter', -0.21, 0.06, -0.21, 0.21, 0.86, 0.21)
  box('bin', 'dead', -0.12, 0.66, 0.205, 0.12, 0.8, 0.215)

  box('tree', 'dark', -0.1, 0, -0.1, 0.1, 5, 0.1)

  const parts = {} as Record<PropModel, Part[]>
  for (const { mesh, chunk } of batch.meshes(paints)) (parts[chunk as PropModel] ??= []).push({ geometry: mesh.geometry, material: mesh.material as THREE.Material, matrix: new THREE.Matrix4() })
  for (const [model, { name, scale, turn }] of Object.entries(scanned) as [PropModel, NonNullable<(typeof scanned)[PropModel]>][]) {
    const fit = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn ?? 0), new THREE.Vector3(...(scale ?? [1, 1, 1])))
    const source = assets.models[name]
    source.updateMatrixWorld(true)
    parts[model] = []
    source.traverse((object) => {
      if (object instanceof THREE.Mesh) parts[model].push({ geometry: object.geometry, material: object.material, matrix: fit.clone().multiply(object.matrixWorld) })
    })
  }
  return parts
}

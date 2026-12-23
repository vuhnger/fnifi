import * as THREE from 'three'
import { FLOOR_HEIGHT, type Room, WALL_THICKNESS } from '../../shared/building.ts'
import { type Prop, type PropModel, props, spots } from '../../shared/furniture.ts'
import { chunkOf } from './batch.ts'
import { at, merged, rod, slab } from './oddities/shapes.ts'
import { placement } from './props.ts'
import { type WallSpot, wallSpots } from './wallSpots.ts'

type Shapes = THREE.BufferGeometry[]

const CLOTH = [0x23303f, 0x4a2320, 0x2c3a2c, 0x5a4a2c, 0x1b1c20]
const BINDERS = [0x1d2f4d, 0x7a1f1c, 0x24252a, 0x3d5a40, 0xb9b3a3, 0x24252a]
const [STEEL, DARK, PAPER, OAK] = [0x7d8385, 0x17181a, 0xcfcabb, 0x7a5a38]

function drawHoseCabinet(): Shapes {
  return [
    slab(0x8c1a15, -0.36, 0.75, 0, 0.36, 1.45, 0.2),
    rod(DARK, at(0, 1.1, 0.2), at(0, 1.1, 0.208), 0.27, 0.27, 20),
    rod(0x5c1512, at(0, 1.1, 0.208), at(0, 1.1, 0.222), 0.2, 0.2, 20),
    rod(STEEL, at(0, 1.1, 0.222), at(0, 1.1, 0.25), 0.05, 0.05),
    slab(STEEL, 0.29, 1.02, 0.2, 0.315, 1.18, 0.225),
  ]
}

function drawFuseCabinet(): Shapes {
  return [
    slab(0x8e9290, -0.28, 1.05, 0, 0.28, 1.85, 0.16),
    slab(0x7b7f7d, -0.25, 1.08, 0.16, 0.25, 1.82, 0.168),
    slab(DARK, 0.19, 1.42, 0.168, 0.22, 1.5, 0.185),
    ...[-0.18, -0.1, 0.06].map((x) => rod(STEEL, at(x, 1.85, 0.05), at(x, 3.2, 0.05), 0.014, 0.014, 6)),
  ]
}

function drawCoatRail(seed: number): Shapes {
  const hooks = [-0.5, -0.25, 0, 0.25, 0.5]
  const worn = hooks.filter((_, index) => (seed * 5 + index * 3) % 7 < 2)
  return [
    slab(OAK, -0.62, 1.66, 0, 0.62, 1.75, 0.025),
    ...hooks.map((x) => rod(DARK, at(x, 1.69, 0.02), at(x, 1.72, 0.09), 0.009, 0.009, 5)),
    ...worn.flatMap((x, index) => {
      const color = CLOTH[(seed + index * 2) % CLOTH.length]
      return [
        rod(color, at(x, 0.92, 0), at(x, 1.52, 0), 0.19, 0.17, 9).scale(1, 1, 0.5),
        rod(color, at(x, 1.52, 0), at(x, 1.7, 0), 0.17, 0.04, 9).scale(1, 1, 0.5),
        ...[-1, 1].map((side) => rod(color, at(x + side * 0.21, 0.98, 0), at(x + side * 0.15, 1.52, 0), 0.05, 0.065, 7)),
      ].map((shape) => shape.translate(0, 0, 0.11))
    }),
  ]
}

function drawBinderShelf(seed: number): Shapes {
  const shapes = [slab(OAK, -0.62, 1.62, 0, 0.62, 1.65, 0.28), slab(STEEL, -0.5, 1.5, 0, -0.48, 1.62, 0.2), slab(STEEL, 0.48, 1.5, 0, 0.5, 1.62, 0.2)]
  for (let index = 0; index < 15; index++) {
    if ((seed + index * index) % 5 === 0) continue
    const x = -0.58 + index * 0.078
    shapes.push(slab(BINDERS[(seed + index * 5) % BINDERS.length], x, 1.65, 0.01, x + 0.07, 1.96, 0.26), slab(PAPER, x + 0.018, 1.82, 0.26, x + 0.052, 1.91, 0.262))
  }
  return shapes
}

function drawTowels(): Shapes {
  return [slab(0xb8bab8, -0.14, 1.25, 0, 0.14, 1.62, 0.12), slab(DARK, -0.11, 1.24, 0.03, 0.11, 1.252, 0.1), slab(PAPER, -0.1, 1.1, 0.06, 0.1, 1.25, 0.063)]
}

const hung: Partial<Record<Room['kind'], ((seed: number) => Shapes)[]>> = {
  corridor: [drawHoseCabinet, drawCoatRail, drawFuseCabinet],
  seminar: [drawCoatRail],
  group: [drawCoatRail],
  terminal: [drawCoatRail, drawFuseCabinet],
  lounge: [drawCoatRail],
  office: [drawBinderShelf],
  print: [drawFuseCabinet, drawBinderShelf],
  toilet: [drawTowels],
  wardrobe: [drawCoatRail],
  nest: [drawFuseCabinet],
}

function drawMug(seed: number): Shapes {
  return [rod([0xb5afa0, 0x7a1f1c, 0x24303f][seed % 3], at(0, 0, 0), at(0, 0.095, 0), 0.036, 0.041), rod(0x1d120a, at(0, 0.095, 0), at(0, 0.0955, 0), 0.034, 0.034)]
}

function drawPapers(seed: number): Shapes {
  return [0, 1, 2].map((sheet) => slab(PAPER, -0.105, 0, -0.148, 0.105, 0.002, 0.148).rotateY(seed + sheet * 0.35).translate(sheet * 0.03, sheet * 0.002, 0))
}

function drawLaptop(): Shapes {
  const screen = [slab(0x3b3e42, -0.16, 0, -0.005, 0.16, 0.21, 0.003), slab(0x07090b, -0.15, 0.01, 0.003, 0.15, 0.2, 0.004)]
  return [slab(0x3b3e42, -0.16, 0, -0.11, 0.16, 0.016, 0.11), slab(DARK, -0.145, 0.016, -0.08, 0.145, 0.018, 0.02), ...screen.map((shape) => shape.rotateX(-0.3).translate(0, 0.014, -0.11))]
}

const leftBehind = [drawMug, drawPapers, drawLaptop, drawPapers, drawMug]
const TABLES = new Set<PropModel>(['seminarTable', 'roundTable', 'longTable', 'coffeeTable', 'officeDesk', 'barTable'])

const isTaken = ({ floor }: Prop, { x, z }: THREE.Vector3) =>
  spots.some((spot) => spot.floor === floor && spot.y > 0 && Math.hypot(spot.x - x, spot.z - z) < 0.3)
  || props.some((other) => other.floor === floor && other.y > 0 && other.y < 1 && Math.hypot(other.x - x, other.z - z) < 0.42)

function dressTable(table: Prop): Shapes {
  const seed = table.id
  const spread = table.model === 'longTable' ? 1.6 : 0.3
  return [-1, 1].flatMap((side, index) => {
    if ((seed * 7 + index * 3) % 5 > 2) return []
    const offset = new THREE.Matrix4().makeRotationY(((seed + index) % 9) * 0.12 - 0.5).setPosition(side * spread, table.height, 0.05)
    const matrix = placement(table).multiply(offset)
    if (isTaken(table, new THREE.Vector3().setFromMatrixPosition(matrix))) return []
    return leftBehind[(seed + index * 2) % leftBehind.length](seed).map((shape) => shape.applyMatrix4(matrix))
  })
}

function dressWall({ floor, x, z, nx, nz, room }: WallSpot, seed: number): Shapes {
  const options = hung[room.kind]
  if (!options || room.id === 'entrance') return []
  const gap = WALL_THICKNESS / 2
  return options[seed % options.length](seed).map((shape) => shape.rotateY(Math.atan2(nx, nz)).translate(x + nx * gap, floor * FLOOR_HEIGHT, z + nz * gap))
}

export function buildDressing() {
  const piles = new Map<string, Shapes>()
  const add = (floor: number, shapes: Shapes) => {
    for (const shape of shapes) {
      shape.computeBoundingBox()
      const chunk = chunkOf(floor, (shape.boundingBox!.min.x + shape.boundingBox!.max.x) / 2)
      piles.set(chunk, [...(piles.get(chunk) ?? []), shape])
    }
  }
  wallSpots(0.27, 2).forEach((spot, index) => add(spot.floor, dressWall(spot, index)))
  for (const prop of props) if (TABLES.has(prop.model)) add(prop.floor, dressTable(prop))
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })
  return [...piles].map(([chunk, shapes]) => {
    const mesh = new THREE.Mesh(merged(shapes), material)
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    return { mesh, chunk }
  })
}

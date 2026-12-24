import * as THREE from 'three'
import { merged, rod, slab } from '../oddities/pieces/shapes.ts'

const SHELL = 0x17181a
const RIM = 0x3a3c3f
const GLASS = 0x05060a
const LAMP = 0x9a9c94
const STRIPES = [0x8d2b22, 0xa8752a, 0x3c6b38, 0x2a4f86]
const HALF = 0.058
const LENS = { x: -0.006, y: 0.066 }

let geometry: THREE.BufferGeometry | null = null
let material: THREE.Material | null = null

function ring(color: number, radius: number, from: number, to: number) {
  return rod(color, new THREE.Vector3(LENS.x, LENS.y, from), new THREE.Vector3(LENS.x, LENS.y, to), radius, radius, 16)
}

const buildCamera = () =>
  merged([
    slab(SHELL, -HALF, 0, -0.07, HALF, 0.034, 0.075),
    slab(GLASS, -HALF + 0.008, 0.014, 0.075, HALF - 0.008, 0.019, 0.0765),
    slab(SHELL, -HALF, 0.034, -0.07, HALF, 0.098, 0.036),
    slab(RIM, -0.036, 0.036, 0.036, 0.026, 0.096, 0.044),
    ring(SHELL, 0.024, 0.044, 0.052),
    ring(GLASS, 0.013, 0.052, 0.0535),
    slab(GLASS, 0.032, 0.072, 0.036, 0.05, 0.088, 0.038),
    slab(SHELL, -HALF, 0.098, 0.004, HALF, 0.136, 0.034),
    slab(LAMP, -HALF + 0.006, 0.106, 0.034, 0.02, 0.13, 0.036),
    ...STRIPES.map((color, index) => slab(color, 0.03 + index * 0.0045, 0.034, 0.0362, 0.0345 + index * 0.0045, 0.066, 0.0375)),
  ])

export function createInstantCamera() {
  geometry ??= buildCamera()
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })
  return new THREE.Group().add(new THREE.Mesh(geometry, material))
}

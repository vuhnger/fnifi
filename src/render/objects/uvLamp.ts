import * as THREE from 'three'
import { at, merged, rod, slab } from '../oddities/pieces/shapes.ts'

const [SHELL, RIDGE, TUBE, METAL] = [0x15161a, 0x2b2d33, 0x5a35d6, 0x8d9094]
const LENGTH = 0.17
const LOW = 0.021

let shape: THREE.BufferGeometry | null = null
let material: THREE.Material | null = null

const buildLamp = () =>
  merged([
    slab(SHELL, -0.024, 0, -LENGTH / 2, 0.024, 0.032, LENGTH / 2),
    ...[-0.052, -0.036, -0.02].map((z) => slab(RIDGE, -0.026, 0.004, z, 0.026, 0.034, z + 0.006)),
    slab(METAL, -0.019, 0.0315, 0.006, 0.019, 0.0325, LENGTH / 2 - 0.006),
    rod(TUBE, at(0, 0.034, 0.012), at(0, 0.034, LENGTH / 2 - 0.012), 0.0085, 0.0085, 9),
    slab(METAL, -0.006, 0.032, -0.012, 0.006, 0.037, -0.002),
    rod(METAL, at(-0.017, LOW, -LENGTH / 2), at(-0.017, LOW, -LENGTH / 2 - 0.02), 0.003, 0.003, 6),
  ])

export function createUvLamp() {
  shape ??= buildLamp()
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 })
  return new THREE.Group().add(new THREE.Mesh(shape, material))
}

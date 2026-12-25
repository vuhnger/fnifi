import * as THREE from 'three'
import { at, merged, painted, rod, slab } from '../oddities/pieces/shapes.ts'

const ENAMEL = 0x1a211c
const WORN = 0x4a4c46
const RUBBER = 0x0c0c0c
const LENS = 0xffe2ae

export const LENS_AT = at(0, -0.13, 0.115)
export const LENS_GLOW = 5

function createCase() {
  return merged([
    slab(ENAMEL, -0.043, -0.19, -0.085, 0.043, -0.07, 0.065),
    slab(WORN, -0.045, -0.078, -0.087, 0.045, -0.068, 0.067),
    slab(WORN, -0.045, -0.193, -0.087, 0.045, -0.184, 0.067),
    rod(ENAMEL, at(0, LENS_AT.y, 0.06), at(0, LENS_AT.y, 0.11), 0.034, 0.053, 24),
    rod(WORN, at(0, LENS_AT.y, 0.105), at(0, LENS_AT.y, 0.114), 0.055, 0.055, 24),
    rod(WORN, at(0, -0.07, -0.062), at(0, -0.008, -0.055), 0.006),
    rod(WORN, at(0, -0.07, 0.042), at(0, -0.008, 0.055), 0.006),
    rod(RUBBER, at(0, -0.005, -0.06), at(0, -0.005, 0.06), 0.011, 0.011, 12),
  ])
}

export function createLantern() {
  const lantern = new THREE.Mesh(createCase(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }))
  const lens = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, emissive: LENS, emissiveIntensity: LENS_GLOW })
  const glass = new THREE.Mesh(painted(new THREE.CircleGeometry(0.047, 24).translate(LENS_AT.x, LENS_AT.y, LENS_AT.z), LENS), lens)
  lantern.add(glass)
  return lantern
}

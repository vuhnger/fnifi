import * as THREE from 'three'
import type { Assets } from '../../engine/assets.ts'

export const HIDE = new THREE.Color(0.075, 0.08, 0.055)
export const BELLY = new THREE.Color(0.17, 0.165, 0.12)
export const PALE = new THREE.Color(0.19, 0.22, 0.18)

export function createHide({ surfaces: { grey_plaster: { normalMap }, concrete_floor_02: { armMap } } }: Assets) {
  return new THREE.MeshStandardMaterial({ vertexColors: true, normalMap, normalScale: new THREE.Vector2(1.6, 1.6), roughnessMap: armMap, roughness: 0.42, side: THREE.DoubleSide })
}

export const mottle = (x: number, y: number) => 0.62 + 0.38 * Math.sin(x * 5.1 + Math.sin(y * 3.3) * 1.7) * Math.sin(y * 4.7 + Math.cos(x * 2.9) * 1.3)

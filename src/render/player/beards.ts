import * as THREE from 'three'
import type { Skull } from './headwear.ts'

const LIP = 0.03
const JAW = 0.06
const LONG = 0.17

function taper(geometry: THREE.BufferGeometry, top: number, length: number) {
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const below = Math.max(0, (top - position.getY(i)) / length)
    position.setX(i, position.getX(i) * (1 - 0.6 * below ** 1.5))
  }
  geometry.computeVertexNormals()
  return geometry
}

export function createBeard(kind: number, { depth, middle }: Skull) {
  if (kind === 1) return new THREE.CapsuleGeometry(0.006, 0.036, 3, 8).rotateZ(Math.PI / 2).translate(0, LIP + 0.012, middle + depth + 0.002)
  if (kind < 2) return null
  const isLong = kind === 3
  const top = LIP - 0.012
  const beard = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI, Math.PI / 2, Math.PI / 2)
    .scale(JAW + (isLong ? 0.006 : 0), isLong ? LONG : 0.065, depth * 0.9 + (isLong ? 0.012 : 0))
    .translate(0, top, middle + 0.008)
  return isLong ? taper(beard, top, LONG) : beard
}

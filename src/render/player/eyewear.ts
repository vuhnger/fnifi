import * as THREE from 'three'
import { mergeGeometries } from '../engine/geometry.ts'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { BROW_TILT, type Skull } from './headwear.ts'

const EYE = { height: 0.075, apart: 0.032, radius: 0.021, temple: 0.066 }
const FOREHEAD = 0.125
const frames = [null, { tube: 0.0013, color: 0xb9b2a2, metalness: 0.9, isDark: false }, { tube: 0.0034, color: 0x141414, metalness: 0, isDark: false }, { tube: 0.0026, color: 0x141414, metalness: 0, isDark: true }] as const

type Piece = { geometry: THREE.BufferGeometry; material: THREE.Material }

const placed = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, turn = new THREE.Euler()) => ({ geometry, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(turn), new THREE.Vector3(1, 1, 1)) })

export function createGlasses(kind: number, { depth, middle }: Skull): Piece[] {
  const frame = frames[kind]
  if (!frame) return []
  const { tube, color, metalness, isDark } = frame
  const front = middle + depth + 0.012
  const temple = depth + 0.005
  const rims = mergeGeometries([
    ...[-1, 1].map((side) => placed(new THREE.TorusGeometry(EYE.radius, tube, 6, 24), side * EYE.apart, EYE.height, front)),
    placed(new THREE.CylinderGeometry(tube, tube, EYE.apart * 2 - EYE.radius * 2, 6), 0, EYE.height + 0.006, front, new THREE.Euler(0, 0, Math.PI / 2)),
    ...[-1, 1].map((side) => placed(new THREE.BoxGeometry(EYE.temple - EYE.apart - EYE.radius, tube * 2.4, tube * 2), side * (EYE.temple + EYE.apart + EYE.radius) / 2, EYE.height + 0.004, front)),
    ...[-1, 1].map((side) => placed(new THREE.BoxGeometry(tube * 1.6, tube * 2.4, temple), side * EYE.temple, EYE.height + 0.004, front - temple / 2)),
  ])
  const material = new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.35 })
  const parts = [{ geometry: rims, material }]
  if (isDark) parts.push({ geometry: mergeGeometries([-1, 1].map((side) => placed(new THREE.CircleGeometry(EYE.radius, 20), side * EYE.apart, EYE.height, front))), material: new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.08, metalness: 0.4 }) })
  return parts
}

export function createGoggles({ width, depth, middle }: Skull): Piece[] {
  const strap = new THREE.CylinderGeometry(1, 1, 0.032, 40, 1, true).scale(width + 0.01, 1, depth + 0.01).rotateX(BROW_TILT).translate(0, FOREHEAD, middle)
  const lens = new RoundedBoxGeometry(0.16, 0.062, 0.036, 4, 0.016).rotateX(-0.35).translate(0, FOREHEAD + 0.03, middle + depth + 0.006)
  return [
    { geometry: strap, material: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.9, side: THREE.DoubleSide }) },
    { geometry: lens, material: new THREE.MeshStandardMaterial({ color: 0xd88a2a, roughness: 0.1, metalness: 0.7 }) },
  ]
}

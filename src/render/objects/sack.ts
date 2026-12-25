import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import { type Part, createGeometry, mergeByMaterial } from '../engine/geometry.ts'

const SIDES = 28
const PROFILE: [radius: number, y: number][] = [
  [0, 0.004], [0.11, 0.002], [0.17, 0.03], [0.195, 0.09], [0.2, 0.16], [0.19, 0.23], [0.165, 0.29], [0.12, 0.345], [0.065, 0.39], [0.024, 0.42], [0.02, 0.44], [0.042, 0.47], [0.075, 0.51], [0.095, 0.55],
]
const LAYERS: [count: number, radius: number, y: number][] = [[7, 0.1, 0.05], [6, 0.085, 0.125], [5, 0.07, 0.2], [2, 0.03, 0.27]]

function createSkin() {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (const [row, [radius, y]] of PROFILE.entries()) {
    for (let side = 0; side <= SIDES; side++) {
      const angle = (side / SIDES) * TAU
      const folds = Math.sin(angle * 9 + row * 0.5) * 0.35 + Math.sin(angle * 5 - row * 0.9) * 0.4 + Math.sin(angle * 14 + row * 1.7) * 0.25
      const reach = radius * (1 + folds * (y > 0.35 ? 0.3 : 0.08))
      positions.push(Math.cos(angle) * reach, y + folds * (row > 11 ? 0.02 : 0.004) * Math.min(1, row), Math.sin(angle) * reach)
      uvs.push(side / SIDES, y)
      if (row === PROFILE.length - 1 || side === SIDES) continue
      const corner = row * (SIDES + 1) + side
      indices.push(corner, corner + SIDES + 1, corner + 1, corner + 1, corner + SIDES + 1, corner + SIDES + 2)
    }
  }
  const geometry = createGeometry({ positions, normals: positions.map(() => 0), uvs, indices })
  geometry.computeVertexNormals()
  return geometry
}

function partsOf(bottle: THREE.Group, place: THREE.Matrix4) {
  const parts: Part[] = []
  bottle.updateMatrixWorld()
  bottle.traverse((child) => {
    if (child instanceof THREE.Mesh) parts.push({ geometry: child.geometry, material: child.material, matrix: place.clone().multiply(child.matrixWorld) })
  })
  return parts
}

export function createSack(bottles: THREE.Group[]) {
  const rng = createRng(47)
  const spots = LAYERS.flatMap(([count, radius, y]) => Array.from({ length: count }, (_, i) => ({ angle: (i / count) * TAU + y * 9, radius, y })))
  const parts = spots.flatMap(({ angle, radius, y }, index) => {
    const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(between(rng, 0.9, 1.9), between(rng, 0, TAU), 0, 'YXZ'))
    const centre = new THREE.Vector3(0, 0.1, 0).applyQuaternion(lean)
    const spot = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius).sub(centre.setY(centre.y * 0.5).multiplyScalar(0.9))
    return partsOf(bottles[index % bottles.length], new THREE.Matrix4().compose(spot, lean, new THREE.Vector3(0.85, 0.85, 0.85)))
  })
  const film = new THREE.MeshStandardMaterial({ color: 0xc9d2d4, roughness: 0.28, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true })
  const group = new THREE.Group()
  group.add(...mergeByMaterial(parts).map(({ geometry, material }) => new THREE.Mesh(geometry, material)))
  const skin = new THREE.Mesh(createSkin(), film)
  skin.renderOrder = 1
  skin.castShadow = true
  group.add(skin)
  return group
}

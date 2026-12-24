import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { at, merged, painted, rod, slab } from '../../oddities/pieces/shapes.ts'

const YELLOW = 0xa8841c
const SHADE = 0x7d6114
const STEEL = 0x77797a
const RUBBER = 0x1b1b1c
const WATER = 0x17130f
const WOOD = 0x8a6b45
const COTTON = 0x8d8778
const STRANDS = 22

function createTub() {
  const outside = new THREE.CylinderGeometry(0.29, 0.235, 0.29, 4, 1, true)
  const inside = new THREE.CylinderGeometry(0.28, 0.225, 0.28, 4, 1, true).scale(-1, 1, 1)
  const shape = (geometry: THREE.BufferGeometry) => geometry.rotateY(Math.PI / 4).scale(1.25, 1, 0.8).translate(0, 0.225, 0)
  return [
    painted(shape(outside), YELLOW),
    painted(shape(inside), SHADE),
    slab(SHADE, -0.205, 0.08, -0.13, 0.205, 0.09, 0.13),
    slab(WATER, -0.235, 0.25, -0.15, 0.235, 0.255, 0.15),
    slab(YELLOW, -0.27, 0.36, 0.158, 0.27, 0.375, 0.18),
    slab(YELLOW, -0.27, 0.36, -0.18, 0.27, 0.375, -0.158),
    slab(YELLOW, 0.25, 0.36, -0.16, 0.27, 0.375, 0.16),
    slab(YELLOW, -0.27, 0.36, -0.16, -0.25, 0.375, 0.16),
  ]
}

const createCastors = () => [-0.17, 0.17].flatMap((x) => [-0.11, 0.11].flatMap((z) => [
  slab(STEEL, x - 0.015, 0.04, z - 0.018, x + 0.015, 0.085, z + 0.018),
  rod(RUBBER, at(x, 0.03, z - 0.012), at(x, 0.03, z + 0.012), 0.03, 0.03, 12),
]))

const createWringer = () => [
  slab(YELLOW, -0.26, 0.375, -0.15, -0.245, 0.56, 0.15),
  slab(YELLOW, -0.05, 0.375, -0.15, -0.035, 0.56, 0.15),
  slab(YELLOW, -0.26, 0.33, -0.155, -0.035, 0.56, -0.14),
  slab(YELLOW, -0.26, 0.33, 0.14, -0.035, 0.56, 0.155),
  slab(SHADE, -0.245, 0.33, -0.14, -0.05, 0.36, 0.14),
  rod(STEEL, at(-0.05, 0.5, 0.17), at(0.13, 0.86, 0.17), 0.009),
  rod(RUBBER, at(0.09, 0.78, 0.17), at(0.14, 0.88, 0.17), 0.016),
]

function createMop() {
  const rng = createRng(214)
  const head = at(-0.145, 0.6, 0)
  return [
    rod(WOOD, head, at(0.12, 1.72, -0.12), 0.0125),
    rod(STEEL, at(-0.155, 0.56, 0), at(-0.13, 0.665, -0.007), 0.028, 0.02),
    ...Array.from({ length: STRANDS }, (_, index) => {
      const angle = (index / STRANDS) * TAU
      const spread = between(rng, 0.4, 1)
      return rod(COTTON, at(-0.15 + Math.cos(angle) * 0.02, 0.59, Math.sin(angle) * 0.02), at(-0.148 + Math.cos(angle) * 0.075 * spread, between(rng, 0.37, 0.43), Math.sin(angle) * 0.11 * spread), 0.009, 0.012, 5)
    }),
  ]
}

export const createMopBucket = () => merged([...createTub(), ...createCastors(), ...createWringer(), ...createMop()])

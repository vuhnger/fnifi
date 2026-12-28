import type * as THREE from 'three'
import type { Dressing } from '../../../../shared/map/replicaFurniture.ts'
import { at, merged, painted, rod, slab } from '../../engine/shapes.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const TEAK = 0x7d5231
const TEAK_EDGE = 0x5a3820
const STEEL = 0x77787a
const BLACK = 0x17171a
const SHELL = 0x2f6460
const ENAMEL = 0x6d715f
const PAPER = 0xcfc6a8
const BINDINGS = [0x6e2a22, 0x2d4152, 0x4c5232, 0x8a6a2c, 0x3a2f2a, 0x9a8f78]

const legs = (halfX: number, halfZ: number, height: number, splay = 0) =>
  [-1, 1].flatMap((sideX) => [-1, 1].map((sideZ) => rod(STEEL, at(sideX * (halfX + splay), 0, sideZ * (halfZ + splay)), at(sideX * halfX, height, sideZ * halfZ), 0.012, 0.012, 6)))

const desk = () => merged([
  slab(TEAK, -0.5, 0.7, -0.3, 0.5, 0.735, 0.3),
  slab(TEAK_EDGE, 0.14, 0.4, -0.27, 0.48, 0.7, 0.27),
  ...[0.41, 0.51, 0.61].flatMap((y) => [slab(TEAK, 0.15, y, 0.27, 0.47, y + 0.085, 0.284), slab(STEEL, 0.27, y + 0.05, 0.284, 0.35, y + 0.06, 0.296)]),
  slab(TEAK_EDGE, -0.48, 0.34, -0.285, 0.14, 0.7, -0.27),
  slab(PAPER, -0.36, 0.735, -0.12, -0.15, 0.752, 0.17),
  ...legs(0.46, 0.26, 0.7),
])

const chair = () => merged([
  painted(new RoundedBoxGeometry(0.42, 0.045, 0.4, 2, 0.02).translate(0, 0.44, 0), SHELL),
  painted(new RoundedBoxGeometry(0.4, 0.3, 0.035, 2, 0.017).rotateX(-0.16).translate(0, 0.7, -0.21), SHELL),
  rod(STEEL, at(-0.13, 0.44, -0.17), at(-0.13, 0.68, -0.23), 0.01, 0.01, 6),
  rod(STEEL, at(0.13, 0.44, -0.17), at(0.13, 0.68, -0.23), 0.01, 0.01, 6),
  ...legs(0.17, 0.16, 0.43, 0.04),
])

const cabinet = () => merged([
  slab(ENAMEL, -0.45, 0.04, -0.22, 0.45, 1.32, 0.2),
  slab(BLACK, -0.43, 0, -0.2, 0.43, 0.04, 0.18),
  ...[0, 1, 2, 3].flatMap((row) => [-0.22, 0.22].flatMap((x) => {
    const y = 0.07 + row * 0.31
    return [slab(0x787c69, x - 0.205, y, 0.2, x + 0.205, y + 0.29, 0.216), slab(STEEL, x - 0.05, y + 0.19, 0.216, x + 0.05, y + 0.205, 0.236), slab(PAPER, x - 0.04, y + 0.225, 0.216, x + 0.04, y + 0.26, 0.219)]
  })),
])

function shelf() {
  const rng = createRng(1967)
  const parts = [slab(TEAK_EDGE, -0.5, 0, -0.17, -0.47, 1.95, 0.17), slab(TEAK_EDGE, 0.47, 0, -0.17, 0.5, 1.95, 0.17), slab(TEAK_EDGE, -0.47, 0, -0.17, 0.47, 1.95, -0.155)]
  for (let board = 0; board < 6; board++) {
    const y = 0.06 + board * 0.375
    parts.push(slab(TEAK, -0.47, y, -0.155, 0.47, y + 0.025, 0.17))
    if (board === 5) continue
    for (let x = -0.45; x < 0.4;) {
      const width = 0.03 + rng() * 0.05
      if (rng() < 0.86) parts.push(slab(BINDINGS[Math.floor(rng() * BINDINGS.length)], x, y + 0.025, -0.13, x + width - 0.004, y + 0.2 + rng() * 0.11, 0.08 + rng() * 0.05))
      x += width
    }
  }
  return merged(parts)
}

const bench = () => merged([
  ...[-0.13, 0, 0.13].map((z) => slab(TEAK, -0.5, 0.42, z - 0.055, 0.5, 0.45, z + 0.055)),
  ...[-0.38, 0.38].flatMap((x) => [slab(BLACK, x - 0.02, 0.38, -0.18, x + 0.02, 0.42, 0.18), slab(BLACK, x - 0.02, 0, -0.16, x + 0.02, 0.38, -0.12), slab(BLACK, x - 0.02, 0, 0.12, x + 0.02, 0.38, 0.16)]),
])

export const createFurniture = (): Record<Dressing, THREE.BufferGeometry> => ({ desk: desk(), chair: chair(), cabinet: cabinet(), shelf: shelf(), bench: bench() })

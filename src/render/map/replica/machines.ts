import * as THREE from 'three'
import { createRng } from '../../../../shared/common/rng.ts'
import { at, merged, painted, rod, slab } from '../../engine/shapes.ts'

const HAMMERED = 0x66675f
const HAMMERED_DARK = 0x44453f
const BARE = 0x9b9c9a
const PIT = 0x0d0d0e
const TOP = 0xc2bda9
const KEY = { light: 0xa7a699, blue: 0x2d5f94, black: 0x141416 }
const CARD = 0xd8c795
const BEIGE = 0xa49a7f
const PUTTY = 0x7c745f
const PAPER = 0xd9d2b8
const TEAL = 0x527a7c
const INK = 0x9a2d25
const TOP_HEIGHT = 0.72

type Profile = readonly (readonly [z: number, y: number])[]

function prism(color: number, profile: Profile, x0: number, x1: number) {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)))
  return painted(new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x0, 0, 0), color)
}

function keys(x0: number, z0: number, y: number, slope: number, columns: number) {
  const rows = [0, 1, 2, 3]
  return rows.flatMap((row) => Array.from({ length: columns }, (_, column) => {
    const isEdge = column < 1 || column > columns - 3
    const [x, z] = [x0 + column * 0.0195 + row * 0.004, z0 + row * 0.021]
    return slab(isEdge ? KEY.blue : KEY.light, x, y - row * slope, z, x + 0.016, y + 0.012 - row * slope, z + 0.017)
  }))
}

const stack = (x: number, y: number, z: number, height: number) => slab(CARD, x - 0.093, y, z - 0.041, x + 0.093, y + height, z + 0.041)

function table(width: number, depth: number, color: number) {
  const [halfX, halfZ] = [width / 2, depth / 2]
  return [
    slab(color, -halfX, TOP_HEIGHT - 0.035, -halfZ, halfX, TOP_HEIGHT, halfZ),
    slab(HAMMERED_DARK, -halfX + 0.08, 0.3, -halfZ + 0.04, halfX - 0.08, TOP_HEIGHT - 0.035, -halfZ + 0.3),
    ...[-1, 1].flatMap((side) => [rod(BARE, at(side * (halfX - 0.05), 0, halfZ - 0.05), at(side * (halfX - 0.05), TOP_HEIGHT - 0.035, halfZ - 0.05), 0.015, 0.015, 6), rod(BARE, at(side * (halfX - 0.05), 0, -halfZ + 0.05), at(side * (halfX - 0.05), TOP_HEIGHT - 0.035, -halfZ + 0.05), 0.015, 0.015, 6)]),
  ]
}

export const createPunch = () => merged([
  ...table(1.06, 0.72, TOP),
  prism(HAMMERED, [[-0.35, 0.72], [0.02, 0.72], [0.02, 0.78], [-0.1, 1.02], [-0.33, 1.02]], -0.47, 0.47),
  prism(PIT, [[-0.2, 0.8], [0.023, 0.8], [-0.03, 0.9], [-0.2, 0.9]], -0.36, 0.4),
  prism(BARE, [[-0.2, 0.9], [-0.026, 0.9], [-0.095, 1.024], [-0.2, 1.024]], -0.4, -0.2),
  prism(HAMMERED, [[-0.2, 0.88], [0.03, 0.88], [-0.02, 1.03], [-0.2, 1.03]], -0.18, 0.02),
  prism(PIT, [[-0.1, 0.91], [0.026, 0.91], [-0.012, 1.01], [-0.1, 1.01]], -0.07, -0.035),
  prism(HAMMERED_DARK, [[-0.2, 0.9], [0.05, 0.9], [0.02, 1], [-0.2, 1]], 0.02, 0.43),
  slab(BARE, -0.34, 0.802, -0.12, -0.18, 0.815, 0.0),
  slab(BARE, 0.12, 0.802, -0.12, 0.38, 0.815, 0.0),
  stack(-0.27, 0.815, -0.06, 0.03),
  stack(0.25, 0.815, -0.06, 0.012),
  prism(PIT, [[0.07, 0.72], [0.33, 0.72], [0.33, 0.735], [0.15, 0.78], [0.07, 0.78]], -0.02, 0.4),
  prism(BARE, [[0.06, 0.78], [0.155, 0.78], [0.1, 0.84], [0.06, 0.84]], -0.01, 0.39),
  ...keys(0.03, 0.18, 0.772, 0.009, 17),
  slab(KEY.blue, 0.09, 0.738, 0.272, 0.3, 0.748, 0.288),
  stack(-0.3, 0.72, 0.18, 0.006),
  stack(-0.28, 0.726, 0.19, 0.004),
])

export const createReader = () => merged([
  slab(HAMMERED_DARK, -0.48, 0, -0.34, 0.48, 0.1, 0.3),
  slab(HAMMERED, -0.5, 0.1, -0.35, 0.5, 0.82, 0.32),
  slab(HAMMERED_DARK, -0.46, 0.15, 0.32, 0.46, 0.5, 0.328),
  ...Array.from({ length: 9 }, (_, index) => slab(PIT, -0.4, 0.19 + index * 0.032, 0.328, 0.4, 0.2 + index * 0.032, 0.332)),
  prism(BARE, [[-0.3, 0.82], [0.28, 0.82], [0.28, 0.87], [-0.3, 1.14]], 0.1, 0.38),
  prism(HAMMERED, [[-0.33, 0.82], [0.3, 0.82], [0.3, 0.92], [-0.33, 1.2]], 0.38, 0.48),
  prism(HAMMERED, [[-0.33, 0.82], [0.3, 0.82], [0.3, 0.92], [-0.33, 1.2]], 0.02, 0.1),
  slab(PIT, -0.44, 0.82, -0.2, -0.02, 0.832, 0.24),
  slab(BARE, -0.44, 0.83, -0.22, -0.02, 0.98, -0.2),
  slab(KEY.black, -0.42, 0.6, 0.32, -0.06, 0.74, 0.334),
])

function drapedPaper(width: number, x: number, z: number, y: number) {
  const parts = [slab(PAPER, x - width / 2, y, z - 0.02, x + width / 2, y + 0.16, z - 0.012)]
  for (let fold = 0; fold < 5; fold++) parts.push(slab(fold % 2 ? 0xc4bda2 : PAPER, x - width / 2, 0.01 + fold * 0.012, z - 0.36, x + width / 2, 0.02 + fold * 0.012, z - 0.08))
  parts.push(slab(PAPER, x - width / 2, 0.05, z - 0.21, x + width / 2, y + 0.05, z - 0.204))
  return parts
}

export const createTeletype = () => merged([
  slab(PUTTY, -0.2, 0.05, -0.2, 0.2, 0.66, 0.08),
  slab(HAMMERED_DARK, -0.25, 0, -0.28, -0.19, 0.05, 0.26),
  slab(HAMMERED_DARK, 0.19, 0, -0.28, 0.25, 0.05, 0.26),
  prism(BEIGE, [[-0.26, 0.64], [0.29, 0.64], [0.3, 0.69], [0.12, 0.76], [0.1, 0.84], [-0.05, 0.9], [-0.26, 0.86]], -0.28, 0.3),
  prism(PUTTY, [[-0.2, 0.86], [0.08, 0.84], [0.02, 0.95], [-0.16, 0.95]], -0.2, 0.2),
  rod(PIT, at(-0.18, 0.945, -0.06), at(0.18, 0.945, -0.06), 0.028, 0.028, 12),
  ...drapedPaper(0.3, 0, -0.03, 0.94),
  prism(PIT, [[0.12, 0.7], [0.27, 0.7], [0.27, 0.706], [0.12, 0.757]], -0.19, 0.19),
  ...keys(-0.17, 0.165, 0.748, 0.014, 17),
  slab(PUTTY, -0.42, 0.62, -0.16, -0.29, 0.8, 0.2),
  slab(PIT, -0.4, 0.8, -0.1, -0.31, 0.84, 0.04),
  rod(PAPER, at(-0.355, 0.845, -0.14), at(-0.355, 0.845, -0.115), 0.075, 0.075, 18),
  slab(PAPER, -0.366, 0.36, 0.2, -0.342, 0.8, 0.203),
  rod(KEY.black, at(0.25, 0.68, 0.29), at(0.25, 0.685, 0.315), 0.018, 0.018, 10),
])

function drawnSheet(radius: number, y: number, z: number) {
  const rng = createRng(33)
  return Array.from({ length: 34 }, () => {
    const [angle, x, isAlong] = [0.25 + rng() * 1.1, -0.2 + rng() * 0.36, rng() < 0.6]
    const middle = at(x, y + Math.sin(angle) * radius, z + Math.cos(angle) * radius)
    const other = isAlong ? at(x + 0.03 + rng() * 0.09, middle.y, middle.z) : at(x, y + Math.sin(angle + 0.22) * radius, z + Math.cos(angle + 0.22) * radius)
    return rod(rng() < 0.2 ? INK : KEY.black, middle, other, 0.0016, 0.0016, 4)
  })
}

export const createPlotter = () => merged([
  ...table(1.1, 0.68, 0x7d5231),
  prism(TEAL, [[-0.3, 0.72], [0.16, 0.72], [0.2, 0.78], [0.12, 0.97], [0, 1], [-0.3, 0.95]], -0.38, -0.27),
  prism(TEAL, [[-0.3, 0.72], [0.16, 0.72], [0.2, 0.78], [0.12, 0.97], [0, 1], [-0.3, 0.95]], 0.27, 0.38),
  slab(TEAL, -0.27, 0.72, -0.3, 0.27, 0.95, -0.24),
  slab(HAMMERED_DARK, -0.27, 0.72, -0.24, 0.27, 0.75, 0.15),
  rod(PAPER, at(-0.27, 0.86, 0.02), at(0.27, 0.86, 0.02), 0.115, 0.115, 28),
  ...drawnSheet(0.116, 0.86, 0.02),
  rod(PAPER, at(-0.27, 0.86, -0.16), at(0.27, 0.86, -0.16), 0.045, 0.045, 14),
  rod(BARE, at(-0.28, 0.9, 0.16), at(0.28, 0.9, 0.16), 0.007, 0.007, 8),
  rod(BARE, at(-0.28, 0.85, 0.17), at(0.28, 0.85, 0.17), 0.007, 0.007, 8),
  slab(BARE, -0.05, 0.83, 0.14, 0.01, 0.92, 0.185),
  rod(BARE, at(-0.02, 0.875, 0.13), at(-0.02, 0.875, 0.22), 0.013, 0.013, 10),
  ...[0.78, 0.82, 0.86].map((y) => rod(KEY.black, at(-0.325, y, 0.17), at(-0.325, y, 0.205), 0.014, 0.014, 10)),
  ...keys(-0.17, 0.235, 0.748, 0.004, 17).slice(0, 34),
])

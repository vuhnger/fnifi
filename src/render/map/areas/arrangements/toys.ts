import { between, shuffled } from '../../../../../shared/common/rng.ts'
import { at, rod, slab } from '../../../engine/shapes.ts'
import { BLOOD, BONE, INK, PAPER, STEEL, type Scene, type Shapes, WOOD, around, ball, count, move, puddle, standing, tip } from './pieces.ts'

const SQUARE = 0.045
const [LIGHT, DARK, DRESS, HAIR, CARD_BACK, BISQUE] = [0xb39a6e, 0x2c1d13, 0x4d4a40, 0x1a120d, 0x53201c, 0x8f887a]

export const chess: Scene = (rng) => {
  const board = () => [slab(WOOD, -0.2, 0, -0.2, 0.2, 0.012, 0.2), slab(LIGHT, -0.18, 0.012, -0.18, 0.18, 0.014, 0.18), ...count(32, (index) => {
    const row = Math.floor(index / 4)
    const [x, z] = [((index % 4) * 2 + (row % 2) - 4) * SQUARE, (row - 4) * SQUARE]
    return slab(DARK, x, 0.014, z, x + SQUARE, 0.0146, z + SQUARE)
  })]
  const piece = (color: number, height: number) => [standing(color, 0, 0, height * 0.75, 0.014, 0.006), ball(color, 0, height * 0.8, 0, 0.0095)]
  const on = (color: number, height: number, column: number, row: number) => move(piece(color, height), (column - 3.5) * SQUARE, (row - 3.5) * SQUARE, 0, 0.0146)
  const getColumnHeight = (column: number) => 0.055 + Math.min(column, 7 - column) * 0.009
  const line = (color: number, back: number, front: number, isMoved: (index: number) => boolean) => [
    ...count(8, (column) => on(color, getColumnHeight(column), column, back)),
    ...count(8, (column) => on(color, 0.042, column, front + (isMoved(column) ? Math.sign(front - back) * (1 + (column % 2)) : 0))),
  ].flat()
  const moved = new Set(shuffled(rng, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 4))
  const king = (color: number) => piece(color, 0.092)
  return (step) => {
    if (step < 2) return [...board(), ...line(DARK, 0, 1, (column) => step === 1 && moved.has(column)), ...line(BONE, 7, 6, (column) => step === 1 && !moved.has(column))]
    if (step === 2) return [...board(), ...line(DARK, 0, 1, (column) => moved.has(column)), ...on(BONE, 0.092, 4, 7), ...count(9, (index) => move(tip(piece(BONE, 0.042), 0.014), 0.26 + (index % 3) * 0.03, -0.1 + index * 0.035, index)).flat()]
    const ring = count(16, (index) => ({ ...around(index, 16, step === 3 ? 0.13 : 0.3), height: getColumnHeight(index % 8) })).flatMap(({ x, z, height }) => move(piece(DARK, height), x, z, 0, step === 3 ? 0.0146 : 0))
    return [...board(), ...ring, ...(step === 3 ? move(king(BONE), 0, 0, 0, 0.0146) : [puddle(BLOOD, 0.01, 0.02, 0.06, 0.05, 0.0152), ...move(tip(king(BONE), 0.014), 0, -0.03, 0.6, 0.0146)])]
  }
}

export const figures: Scene = (rng, players) => {
  const man = (height: number, thick: number, color: number, isWhole = true) => {
    const [hip, neck, reach] = [height * 0.46, height * 0.82, height * 0.5]
    return [
      ...[-1, 1].flatMap((side) => [rod(color, at(side * height * 0.1, 0, 0), at(0, hip, 0), thick, thick, 5), rod(color, at(0, neck * 0.95, 0), at(side * height * 0.17, neck - reach, height * 0.05), thick, thick, 5)]),
      rod(color, at(0, hip, 0), at(0, neck, 0), thick, thick, 5),
      ...(isWhole ? [ball(color, 0, height * 0.91, 0, height * 0.085, 1.15)] : []),
    ]
  }
  const small = (isWhole = true) => man(0.075, 0.0022, STEEL, isWhole)
  const tall = () => man(0.24, 0.0042, INK)
  const places = count(players, (index) => ({ x: (index - (players - 1) / 2) * 0.075, yaw: between(rng, -0.3, 0.3) }))
  return (step) => {
    const fallen = [0, 0, 1, players - 1, players][step]!
    const row = places.flatMap(({ x, yaw }, index) => move(index < fallen ? tip(small(step < 4), 0.004) : small(), x, 0.06, yaw))
    const heads = step === 4 ? places.map((_, index) => ball(STEEL, 0.02 + index * 0.012, 0.0065, 0.2 + (index % 2) * 0.012, 0.0065)) : []
    return [...row, ...heads, ...(step > 0 ? move(tall(), [0, -0.2, 0.1, 0, 0][step]!, [0, -0.24, -0.08, -0.01, 0.2][step]!) : [])]
  }
}

export const doll: Scene = (rng) => {
  const hair = rng() < 0.5 ? HAIR : 0x3a2413
  const head = (): Shapes => [
    ball(BISQUE, 0, 0, 0, 0.036, 1.12, 0.95),
    ball(hair, 0, 0.0115, -0.009, 0.0385, 1.04, 0.93),
    ball(BISQUE, 0, -0.0035, 0.0322, 0.0036, 1.5, 0.9),
    rod(INK, at(0.004, 0.02, 0.0302), at(0.011, 0.006, 0.0325), 0.0006, 0.0005, 4),
    rod(INK, at(0.011, 0.006, 0.0325), at(0.0085, -0.012, 0.0318), 0.0005, 0.0004, 4),
    rod(INK, at(0.011, 0.006, 0.0325), at(0.021, -0.006, 0.0268), 0.0005, 0.0003, 4),
    ...[-1, 1].flatMap((side) => [ball(BONE, side * 0.0125, 0.003, 0.0302, 0.0054, 0.8, 0.6), ball(INK, side * 0.0125, 0.0035, 0.0322, 0.0031, 1, 0.6), rod(hair, at(side * 0.018, 0.0108, 0.0305), at(side * 0.0075, 0.0128, 0.0335), 0.0011, 0.0009, 4), rod(hair, at(side * 0.033, 0.006, 0.002), at(side * 0.036, -0.062, 0.006), 0.0115, 0.007, 7)]),
    slab(BLOOD, -0.0045, -0.0178, 0.029, 0.0045, -0.0162, 0.0328),
  ]
  const body = (isStanding: boolean) => {
    const base = isStanding ? 0.1 : 0.012
    const foot = (side: number) => (isStanding ? at(side * 0.018, 0.006, 0.004) : at(side * 0.028, 0.014, 0.125))
    return [
      rod(DRESS, at(0, base - (isStanding ? 0.035 : 0.01), 0), at(0, base + 0.1, 0), 0.058, 0.022, 12),
      ...[-1, 1].flatMap((side) => [rod(BISQUE, at(side * 0.018, base + 0.012, 0), foot(side), 0.011, 0.008, 7), ball(INK, foot(side).x, foot(side).y + 0.002, foot(side).z + 0.008, 0.012, 0.8, 1.5), rod(DRESS, at(side * 0.02, base + 0.09, 0), at(side * 0.052, base + 0.035, 0.022), 0.011, 0.009, 7), ball(BISQUE, side * 0.054, base + 0.028, 0.026, 0.0085)]),
      rod(BISQUE, at(0, base + 0.095, 0), at(0, base + 0.115, 0), 0.0095, 0.0095, 7),
    ]
  }
  const whole = (isStanding: boolean, tilt = 0) => [...body(isStanding), ...head().map((shape) => shape.rotateZ(tilt).translate(0, isStanding ? 0.25 : 0.162, 0))]
  return (step) => {
    if (step === 4) return [...body(true), puddle(BLOOD, 0, 0.01, 0.05, 0.05), ...move(head().map((shape) => shape.rotateX(-0.9)), 0.03, 0.15, -0.3, 0.038)]
    return move(whole(step === 3, step === 3 ? 0.35 : 0), 0, step * 0.05, [Math.PI, 1.7, 0, 0][step]!)
  }
}

export const cards: Scene = (rng) => {
  const card = () => slab(PAPER, -0.03, 0, -0.0006, 0.03, 0.088, 0.0006)
  const tent = (x: number, y: number) => [-1, 1].map((side) => card().rotateY(Math.PI / 2).rotateZ(side * 0.36).translate(x + side * 0.031, y, 0))
  const floor = (x: number, y: number) => slab(PAPER, x - 0.044, y, -0.03, x + 0.044, y + 0.0012, 0.03)
  const tier = (level: number) => count(4 - level, (index) => {
    const x = (index - (3 - level) / 2) * 0.072
    return [...tent(x, level * 0.085), ...(index < 3 - level ? [floor(x + 0.036, (level + 1) * 0.0835)] : [])]
  }).flat()
  const strewn = count(26, () => ({ x: between(rng, -0.3, 0.3), z: between(rng, -0.2, 0.24), yaw: between(rng, 0, 6) }))
  return (step) => {
    if (step === 0) return [slab(CARD_BACK, -0.03, 0, -0.044, 0.03, 0.017, 0.044)]
    if (step < 4) return count([0, 2, 3, 4][step]!, tier).flat()
    return [...strewn.flatMap(({ x, z, yaw }, index) => move([slab(CARD_BACK, -0.03, 0, -0.044, 0.03, 0.0008, 0.044)], x, z, yaw, index * 0.0008)), ...move([slab(PAPER, -0.03, 0, -0.044, 0.03, 0.001, 0.044), slab(INK, -0.004, 0.001, -0.02, 0.004, 0.0015, 0.008), ball(INK, 0, 0.001, -0.022, 0.0075, 0.1), slab(INK, -0.014, 0.001, -0.008, 0.014, 0.0015, -0.004)], 0, 0.1, 0, 0.024)]
  }
}

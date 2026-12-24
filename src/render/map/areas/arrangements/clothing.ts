import { CEILING_HEIGHT } from '../../../../../shared/map/building.ts'
import { between, pick } from '../../../../../shared/common/rng.ts'
import { HAND, drawPrint } from '../../../oddities/mishaps/prints.ts'
import { at, rod, slab } from '../../../oddities/pieces/shapes.ts'
import { BLOOD, INK, PAPER, STEEL, type Scene, around, ball, count, lying, move, puddle, standing, tip } from './pieces.ts'

const SHOES = 16
const SHIRTS = 5
const LEATHERS = [0x2a1c14, 0x15161a, 0x4a4438, 0x3a1614, 0x5a5650, 0x1c2738]
const CLOTHS = [0x7d7a70, 0x2a3140, 0x4d2320, 0x59594a, 0x8f897a]
const [RUBBER, NYLON, LINING] = [0x8d8a80, 0x24352c, 0x5a3b22]

export const shoes: Scene = (rng) => {
  const kinds = count(SHOES, () => ({ color: pick(rng, LEATHERS), size: between(rng, 0.72, 1.05), sway: between(rng, -0.16, 0.16) }))
  const shoe = (color: number) => [slab(RUBBER, -0.036, 0, -0.11, 0.036, 0.017, 0.12), ball(color, 0, 0.026, 0.06, 0.038, 0.72, 1.6), ball(color, 0, 0.034, -0.03, 0.037, 0.95, 2), ball(INK, 0, 0.0635, -0.045, 0.025, 0.4, 1.6), ...count(3, (index) => rod(PAPER, at(-0.016, 0.062 - index * 0.007, 0.02 + index * 0.018), at(0.016, 0.062 - index * 0.007, 0.024 + index * 0.018), 0.0022, 0.0022, 4))]
  return (step) =>
    kinds.flatMap(({ color, size, sway }, index) => {
      const shape = shoe(color).map((part) => part.scale(size, size, size))
      const [row, column] = [Math.floor(index / 4), index % 4]
      const isTurned = step >= 2 || (step === 1 && (index * 7) % 5 < 2)
      if (step < 3) return move(shape, (column - 1.5) * 0.3 + (index % 2 ? -0.05 : 0.05), (row - 1.5) * 0.34, (isTurned ? 0 : Math.PI) + sway * (isTurned ? 0.3 : 1))
      const { x, z } = around(index, SHOES, 0.66)
      return move(shape, x, z, Math.atan2(-x, -z))
    })
}

export const shirts: Scene = (rng) => {
  const places = count(SHIRTS, (index) => ({ ...around(index, SHIRTS, between(rng, 0.3, 0.46)), color: CLOTHS[index % CLOTHS.length]!, drop: between(rng, 0.12, 0.3), yaw: between(rng, 0, 6) }))
  const shirt = (color: number, isPointing: boolean) => [
    rod(color, at(0, -0.62, 0), at(0, -0.13, 0), 0.205, 0.185, 14).scale(1, 1, 0.34),
    rod(color, at(0, -0.13, 0), at(0, -0.02, 0), 0.185, 0.07, 14).scale(1, 1, 0.34),
    rod(INK, at(0, -0.022, 0), at(0, -0.019, 0), 0.062, 0.062, 10).scale(1, 1, 0.5),
    ...[-1, 1].flatMap((side) => {
      const [shoulder, elbow, cuff] = isPointing ? [at(side * 0.17, -0.1, 0), at(side * 0.19, -0.13, 0.25), at(side * 0.12, -0.14, 0.52)] : [at(side * 0.17, -0.1, 0), at(side * 0.27, -0.34, 0.01), at(side * 0.28, -0.6, 0.03)]
      return [rod(color, shoulder, elbow, 0.062, 0.056, 9), rod(color, elbow, cuff, 0.056, 0.05, 9), rod(INK, cuff, cuff.clone().lerp(elbow, -0.004), 0.043, 0.043, 9)]
    }),
    ...count(5, (index) => ball(PAPER, 0, -0.16 - index * 0.09, 0.063 + index * 0.0015, 0.006)),
  ]
  return (step) =>
    places.flatMap(({ x, z, color, drop, yaw }) => {
      const top = CEILING_HEIGHT - drop
      const stained = step === 3 ? [ball(BLOOD, 0.03, -0.4, 0.045, 0.06, 2.6, 0.45), puddle(BLOOD, 0, 0, 0.11, 0.085, 0.003 - top)] : []
      return move([...shirt(color, step >= 2), ...stained, rod(PAPER, at(0, -0.03, 0), at(0, drop - 0.002, 0), 0.0025, 0.0025, 4)], x, z, step === 0 ? yaw : 0, top)
    })
}

export const bedding: Scene = (rng) => {
  const tins = count(6, () => ({ x: between(rng, 0.42, 0.68), z: between(rng, -0.45, 0.25), isDown: rng() < 0.4, yaw: between(rng, 0, 3) }))
  const hairs = count(26, () => [between(rng, -0.09, 0.09), between(rng, -0.12, 0.1), between(rng, 0, 3)] as const)
  const tin = () => [rod(STEEL, at(0, 0, 0), at(0, 0.09, 0), 0.034, 0.034, 12), rod(LINING, at(0, 0.015, 0), at(0, 0.075, 0), 0.0346, 0.0346, 12), rod(INK, at(0, 0.09, 0), at(0, 0.0905, 0), 0.03, 0.03, 12)]
  const bag = (height: number) =>
    count(15, (index) => {
      const tall = 0.3 + height * (0.65 + 0.35 * Math.sin(index * 0.5))
      return ball(NYLON, 0, 0.13 * tall - 0.01, -0.44 + index * 0.085, 0.13, tall, 0.72).scale(1.75 - index * 0.04, 1, 1)
    })
  const open = () => [slab(NYLON, -0.27, 0, -0.55, 0.24, 0.02, 0.82), slab(LINING, -0.24, 0.02, -0.52, 0.21, 0.026, 0.8), ...count(6, (index) => ball(NYLON, 0.24, 0.03, -0.45 + index * 0.23, 0.07, 0.6, 1.9))]
  return (step) => [
    slab(PAPER, -0.21, 0, -0.84, 0.19, 0.055, -0.58),
    ...hairs.slice(0, step * 9).map(([x, z, yaw]) => lying(INK, x, -0.71 + z, 0.0035, 0.17, yaw, 0.058)),
    ...(step === 3 ? [...open(), puddle(BLOOD, -0.02, 0.1, 0.17, 0.42, 0.028)] : bag([0, 0.6, 0.85][step]!)),
    ...(step === 2 ? [ball(INK, 0, 0.14, -0.6, 0.095)] : []),
    ...tins.flatMap(({ x, z, isDown, yaw }) => move(isDown ? tip(tin(), 0.034) : tin(), x, z, yaw)),
    standing(PAPER, 0.5, -0.62, 0.06, 0.018),
    ...count(4 + step * 2, (index) => lying(INK, -0.55 + index * 0.03, -0.3, 0.007, 0.12, 0, 0.003)),
    ...(step === 3 ? [-0.62, -0.5].map((x, index) => drawPrint(HAND, index ? 1 : -1, BLOOD).rotateX(-Math.PI / 2).translate(x, 0.004, 0.2 + index * 0.18)) : []),
  ]
}

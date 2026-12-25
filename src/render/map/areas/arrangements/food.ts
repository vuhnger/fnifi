import { TAU } from '../../../../../shared/common/math.ts'
import { between, pick } from '../../../../../shared/common/rng.ts'
import { at, rod, slab } from '../../../engine/shapes.ts'
import { BLOOD, BONE, INK, PORCELAIN, SKIN, STEEL, type Scene, type Shapes, around, ball, count, move, puddle, standing, tip, turned } from './pieces.ts'

const [ICING, SPONGE, JAM, CARROT, BREAD, BOX, MEAT, WAX] = [0xbfb4a6, 0x8d6a3c, 0x4b0b0a, 0xa3521c, 0x9a7442, 0x35505a, 0x5a1512, 0xa89a7a]
const SLICES = 8

const plate = () => turned(PORCELAIN, [[0, 0], [0.08, 0], [0.123, 0.018], [0.12, 0.02], [0.075, 0.006], [0, 0.006]])
const mug = (color: number) => [
  turned(color, [[0, 0], [0.036, 0], [0.04, 0.006], [0.041, 0.095], [0.037, 0.095], [0.036, 0.012], [0, 0.012]]),
  ...[[0.04, 0.078, 0.064, 0.07], [0.064, 0.07, 0.064, 0.035], [0.064, 0.035, 0.04, 0.024]].map(([x1, y1, x2, y2]) => rod(color, at(x1!, y1!, 0), at(x2!, y2!, 0), 0.0055, 0.0055, 6)),
]
const knife = () => [slab(STEEL, -0.009, 0, -0.13, 0.009, 0.002, 0.02), slab(INK, -0.009, 0, 0.02, 0.009, 0.013, 0.12)]
const stuckKnife = () => knife().map((shape) => shape.rotateX(-Math.PI / 2 + 0.12).translate(0, 0.118, 0))
const finger = () => [rod(SKIN, at(0, 0.0085, 0.03), at(0, 0.0085, -0.02), 0.0085, 0.0078, 8), ball(SKIN, 0, 0.0085, -0.02, 0.0078, 1, 1.3), slab(BONE, -0.005, 0.0135, -0.028, 0.005, 0.0165, -0.015), ball(JAM, 0, 0.0085, 0.031, 0.0078, 1, 0.5)]
const carrot = () => [rod(CARROT, at(0, 0.008, 0.035), at(0, 0.008, -0.035), 0.0085, 0.006, 6)]
const wedge = () => [slab(SPONGE, -0.03, 0.007, -0.05, 0.03, 0.03, 0.05), slab(JAM, -0.03, 0.03, -0.05, 0.03, 0.037, 0.05), slab(SPONGE, -0.03, 0.037, -0.05, 0.03, 0.06, 0.05), slab(ICING, -0.031, 0.06, -0.051, 0.031, 0.068, 0.051)]

const slice = (index: number) => {
  const layers = [[SPONGE, 0.012, 0.045], [JAM, 0.045, 0.052], [SPONGE, 0.052, 0.088], [ICING, 0.088, 0.1]]
  return count(3, (part) => ((index + (part + 0.5) / 3) / SLICES) * TAU).flatMap((angle) => layers.map(([color, low, high]) => slab(color!, -0.0136, low!, 0.002, 0.0136, high!, 0.104).rotateY(angle)))
}

export const cake: Scene = (_, players) => {
  const candle = (index: number) => {
    const { x, z } = around(index, players, 0.055)
    return [rod(WAX, at(x, 0.1, z), at(x, 0.15, z), 0.004, 0.004, 6), rod(INK, at(x, 0.15, z), at(x, 0.158, z), 0.0012, 0.0008, 4)]
  }
  const served = (amount: number) => count(amount, (index) => move([plate(), ...wedge()], -0.32 + (index % 2) * 0.64, -0.12 + Math.floor(index / 2) * 0.26, index * 1.7)).flat()
  return (step) => {
    const left = [SLICES, SLICES - 1, SLICES - 3, 2, 0][step]!
    const stand = turned(PORCELAIN, [[0, 0], [0.07, 0], [0.13, 0.008], [0.13, 0.012], [0, 0.012]])
    if (step === 4) return [stand, puddle(JAM, 0.01, 0.02, 0.09, 0.07, 0.0135), ...count(players, (index) => move([rod(WAX, at(0, 0.004, -0.025), at(0, 0.004, 0.025), 0.004, 0.004, 6), rod(INK, at(0, 0.004, 0.025), at(0, 0.004, 0.033), 0.0012, 0.0008, 4)], (index - 2) * 0.03, 0.2, index * 0.9)).flat(), ...stuckKnife().map((shape) => shape.translate(0, 0.01, 0)), ...served(4)]
    return [stand, ...count(left, slice).flat(), ...(step < 2 ? count(players, candle).flat() : []), ...served([0, 1, 2, 3][step]!), ...(step === 0 ? [] : move(knife(), 0.19, 0.12, 0.5))]
  }
}

export const lunch: Scene = (rng) => {
  const turns = count(6, () => between(rng, -0.25, 0.25))
  const box = [slab(BOX, -0.11, 0, -0.08, 0.11, 0.004, 0.08), slab(BOX, -0.11, 0, -0.08, -0.107, 0.05, 0.08), slab(BOX, 0.107, 0, -0.08, 0.11, 0.05, 0.08), slab(BOX, -0.11, 0, -0.08, 0.11, 0.05, -0.077), slab(BOX, -0.11, 0, 0.077, 0.11, 0.05, 0.08), ...move([slab(BOX, -0.112, 0, -0.082, 0.112, 0.008, 0.082)], -0.26, 0.03, 0.4)]
  const bread = (bite: number) => [slab(BREAD, -0.095, 0.004, -0.06 + bite, -0.005, 0.018, 0.06), slab(MEAT, -0.092, 0.018, -0.056 + bite, -0.008, 0.022, 0.056), slab(BREAD, -0.095, 0.022, -0.06 + bite, -0.005, 0.036, 0.06)]
  const sticks = (fingers: number) => turns.slice(1).map((turn, index) => move(index < fingers ? finger() : carrot(), 0.02 + index * 0.017, 0, turn * 0.3, 0.005)).flat()
  return (step) => {
    if (step === 4) return [...box.map((shape) => shape.clone()), puddle(BLOOD, 0.02, 0, 0.07, 0.06, 0.006), puddle(BLOOD, 0.05, 0.16, 0.05, 0.08), ...move(finger(), 0.05, 0.2, Math.PI)]
    return [...box.map((shape) => shape.clone()), ...bread([0, 0.03, 0.05, 0.08][step]!), ...sticks([0, 0, 1, 5][step]!)]
  }
}

export const meal: Scene = (rng) => {
  const lean = between(rng, -0.3, 0.3)
  const cutlery = () => [...move(knife(), 0.18, 0.02), ...move([slab(STEEL, -0.004, 0, -0.03, 0.004, 0.003, 0.11), slab(STEEL, -0.012, 0, -0.045, 0.012, 0.003, -0.03), ...[-0.012, -0.002, 0.008].map((x) => slab(STEEL, x, 0, -0.09, x + 0.004, 0.003, -0.045))], -0.18, 0.02)]
  const steak = (share: number): Shapes => [ball(MEAT, 0, 0.017, 0, 0.065 * share, 0.24, 0.8), ball(BONE, 0.02 * share, 0.023, -0.02, 0.02, 0.35, 0.7)]
  const bones = count(5, (index) => ({ turn: index * 0.9 + lean, x: between(rng, -0.05, 0.05), z: between(rng, -0.05, 0.05) }))
  return (step) => {
    const stain = step > 0 ? [puddle(BLOOD, 0, 0.01, 0.07, 0.06, 0.0075)] : []
    if (step === 3) return [plate(), ...stain, ...cutlery(), ...bones.flatMap(({ turn, x, z }) => move([rod(BONE, at(0, 0.014, -0.035), at(0, 0.014, 0.035), 0.0045, 0.0045, 6), ball(BONE, 0, 0.014, -0.036, 0.0075), ball(BONE, 0, 0.014, 0.036, 0.0075)], x, z, turn))]
    if (step === 4) return [plate(), ...stain, ...move([plate(), ...stain.map((shape) => shape.clone())], 0, 0.3), ...stuckKnife().map((shape) => shape.translate(0.17, 0, 0.3)), ...move(finger(), -0.02, 0.3, 2.4, 0.007), ...cutlery()]
    return [plate(), ...stain, ...(step > 0 ? steak([0, 1, 0.7][step]!) : []), ...cutlery()]
  }
}

export const mugs: Scene = (rng) => {
  const color = pick(rng, [0x6d2a22, 0x34465c, 0xb9b4a6, 0x3f4a35])
  const places = count(9, (index) => ({ ...around(index, 9, 0.24 + between(rng, -0.015, 0.015)), yaw: between(rng, 0, 6) }))
  const full = () => [...mug(color), puddle(INK, 0, 0, 0.036, 0.036, 0.082)]
  return (step) => {
    if (step === 0) return full()
    if (step === 4) return [puddle(BLOOD, 0.04, 0.03, 0.31, 0.22), ...places.flatMap(({ x, z, yaw }) => move(tip(mug(color), 0.041), x, z, yaw))]
    return places.slice(0, [0, 3, 6, 9][step]).flatMap(({ x, z, yaw }) => move(step === 3 ? mug(color).map((shape) => shape.rotateX(Math.PI).translate(0, 0.095, 0)) : full(), x, z, yaw)).concat(step === 3 ? [standing(BONE, 0, 0, 0.05, 0.011, 0.008)] : [])
  }
}

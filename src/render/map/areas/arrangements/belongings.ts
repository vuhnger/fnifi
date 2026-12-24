import { between, pick } from '../../../../../shared/common/rng.ts'
import { strip } from '../../disorder/bits.ts'
import { FOOT, HAND, drawPrint, sideOf } from '../../../oddities/mishaps/prints.ts'
import { at, rod, slab } from '../../../oddities/pieces/shapes.ts'
import { BLOOD, BONE, INK, PAPER, PORCELAIN, STEEL, type Scene, type Shapes, around, ball, count, move, puddle, tip, turned } from './pieces.ts'

const [RED_PAPER, LEATHER, SOLE, PENCIL, HAIR, SHELL] = [0x7a1512, 0x2a1c14, 0x0f0e0d, 0xa87c1f, 0x17110c, 0x9da08d]
const HAIRS = 44
const CUT_HAND: typeof HAND = [[0, -0.008, 0.05, 0.062, 0], [-0.045, 0.004, 0.026, 0.016, 0.6], ...HAND]

export const teeth: Scene = (rng) => {
  const lean = count(28, () => between(rng, -0.2, 0.2))
  const tooth = (index: number) => [slab(BONE, -0.0045, 0.012, -0.004, 0.0045, 0.021, 0.004), ...[-1, 1].map((side) => rod(0x8a6b45, at(side * 0.0025, 0.0125, 0), at(side * 0.0032, 0, 0), 0.0024, 0.0008, 5))].map((shape) => shape.scale(1.45, 1.45, 1.45).rotateZ(lean[index]! * 0.4))
  const row = (amount: number) => count(amount, (index) => move(tooth(index), ((index % 14) - Math.min(amount, 14) / 2) * 0.021, Math.floor(index / 14) * 0.035, lean[index]))
  const arch = (index: number) => {
    const angle = ((index % 14) / 13 - 0.5) * 2.9
    return move(tooth(index), Math.sin(angle) * 0.075, Math.cos(angle) * 0.1 + (index < 14 ? 0 : 0.035) - 0.02, angle, index < 14 ? 0 : 0.03)
  }
  return (step) => (step === 4 ? [puddle(BLOOD, 0, 0.05, 0.12, 0.1), ...count(28, arch).flat()] : row([1, 5, 14, 28][step]!).flat())
}

export const paperHands: Scene = (rng) => {
  const places = count(14, (index) => ({ ...around(index, 14, between(rng, 0.17, 0.3)), lift: between(rng, 0.002, 0.012), size: between(rng, 0.85, 1.15) }))
  const scissors = () => [-1, 1].flatMap((side) => [slab(STEEL, -0.005, 0, -0.09, 0.005, 0.003, 0.01).rotateY(side * 0.16), rod(INK, at(side * 0.012, 0.005, 0.02), at(side * 0.026, 0.005, 0.07), 0.006, 0.007, 6)])
  const hand = (index: number, size: number) => drawPrint(CUT_HAND, sideOf(index), RED_PAPER).scale(size, size, size).rotateX(-Math.PI / 2 + 0.12)
  return (step) => [
    ...move(scissors(), 0.05, 0.02, 0.7 + step),
    ...(step < 3 ? [slab(RED_PAPER, -0.16, 0, -0.06, -0.02, 0.0012 * (3 - step), 0.1)] : []),
    ...places.slice(0, [0, 2, 5, 9, 14][step]).map(({ x, z, lift, size }, index) => hand(index, size).rotateY(step === 4 ? Math.PI : Math.atan2(-x, -z)).translate(x, lift + 0.012, z + (step === 4 ? 0.08 : 0))),
  ]
}

export const pencils: Scene = (rng) => {
  const pencil = () => [rod(PENCIL, at(0, 0.02, 0), at(0, 0.16, 0), 0.0037, 0.0037, 6), rod(BONE, at(0, 0.16, 0), at(0, 0.175, 0), 0.0037, 0.0012, 6), rod(INK, at(0, 0.175, 0), at(0, 0.18, 0), 0.0012, 0.0004, 5), rod(RED_PAPER, at(0, 0.008, 0), at(0, 0.02, 0), 0.0037, 0.0037, 6)]
  const cup = () => turned(INK, [[0, 0], [0.038, 0], [0.038, 0.1], [0.035, 0.1], [0.035, 0.006], [0, 0.006]])
  const leans = count(13, () => between(rng, -0.18, 0.18))
  const inCup = (index: number) => pencil().map((shape) => shape.rotateZ(leans[index]!).translate(leans[index]! * 0.1, 0.004, leans[12 - index]! * 0.1))
  const upright = (index: number, amount: number, radius: number) => move(pencil().map((shape) => shape.translate(0, -0.008, 0)), ...(Object.values(around(index, amount, radius)) as [number, number]))
  return (step) => {
    if (step === 4) return [...count(13, (index) => upright(index, 13, 0.17)).flat(), slab(PAPER, -0.1, 0, -0.07, 0.1, 0.001, 0.07), puddle(BLOOD, 0.01, 0.01, 0.045, 0.03, 0.002), ...move(tip(pencil(), 0.005), 0, -0.08, 0.3)]
    const out = [0, 1, 5, 11][step]!
    return [...(step < 3 ? [cup()] : move(tip([cup()], 0.04), 0.3, -0.05, 1.2)), ...count(step < 3 ? 9 - out : 0, inCup).flat(), ...count(out, (index) => upright(index, step === 1 ? 1 : out, 0.17)).flat()]
  }
}

export const boots: Scene = (rng) => {
  const boot = (side: number) => [
    slab(SOLE, -0.043, 0, -0.12, 0.043, 0.022, 0.13),
    ball(LEATHER, 0, 0.034, 0.055, 0.0435, 0.82, 1.7),
    ball(LEATHER, 0, 0.05, -0.012, 0.043, 1.05, 1.7),
    ball(LEATHER, 0, 0.05, -0.075, 0.044, 1.2, 1.05),
    rod(LEATHER, at(0, 0.06, -0.06), at(side * 0.004, 0.23, -0.065), 0.043, 0.05, 12),
    rod(INK, at(side * 0.004, 0.229, -0.065), at(side * 0.004, 0.2305, -0.065), 0.043, 0.043, 12),
    ...count(5, (index) => rod(PAPER, at(-0.022, 0.095 + index * 0.024, -0.012 - index * 0.004), at(0.022, 0.1 + index * 0.024, -0.012 - index * 0.004), 0.0022, 0.0022, 4)),
  ]
  const apart = between(rng, 0.06, 0.075)
  const pair = (yaw: number, z: number) => move([-1, 1].flatMap((side) => move(boot(side), side * apart, 0, side * 0.08)), 0, z, yaw)
  return (step) => {
    if (step === 4) return [puddle(BLOOD, 0, 0.02, 0.17, 0.16), ...pair(0, 0.08), ...[-1, 1].flatMap((side) => [rod(BONE, at(side * 0.07, 0.15, 0.015), at(side * 0.07, 0.285, 0.015), 0.012, 0.016, 8), puddle(RED_PAPER, side * 0.07, 0.015, 0.045, 0.045, 0.2315)])]
    if (step === 2) return [...move(boot(1), 0.07, 0.05), ...move(boot(-1).map((shape) => shape.rotateZ(Math.PI / 2).translate(0.03, 0.05, 0)), -0.15, 0, 0.9)]
    return [...pair([Math.PI, Math.PI / 2, 0, 0][step]!, step * 0.03), ...(step === 3 ? count(4, (index) => drawPrint(FOOT, sideOf(index)).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(sideOf(index) * 0.06, 0.002, -0.3 + index * 0.05)) : [])]
  }
}

export const glasses: Scene = (rng) => {
  const pairs = count(5, () => ({ x: between(rng, -0.3, 0.3), z: between(rng, -0.18, 0.18), size: between(rng, 0.92, 1.08), color: pick(rng, [INK, STEEL, 0x4a2a16]) }))
  const rim = (color: number, x: number) => count(10, (index) => {
    const [from, to] = [index, index + 1].map((step) => around(step, 10, 0.024))
    return rod(color, at(x + from!.x * 1.1, 0.026 + from!.z * 0.85, 0), at(x + to!.x * 1.1, 0.026 + to!.z * 0.85, 0), 0.0016, 0.0016, 4)
  })
  const pair = (color: number, isOpen: boolean): Shapes => [
    ...[-0.034, 0.034].flatMap((x) => rim(color, x)),
    rod(color, at(-0.009, 0.031, 0), at(0.009, 0.031, 0), 0.0016, 0.0016, 4),
    ...[-1, 1].map((side) => rod(color, at(side * 0.062, 0.032, 0), isOpen ? at(side * 0.064, 0.022, -0.13) : at(side * -0.055, 0.03, -0.006 - side * 0.003), 0.0016, 0.0014, 4)),
  ]
  const eyes = () => [-0.034, 0.034].flatMap((x) => [ball(PORCELAIN, x, 0.018, -0.022, 0.0135), ball(0x3f5a52, x, 0.0195, -0.0115, 0.0062, 1, 0.5), ball(INK, x, 0.02, -0.0092, 0.0034, 1, 0.4)])
  return (step) => {
    const shown = pairs.slice(0, [1, 1, 3, 5, 5][step])
    return shown.flatMap(({ x, z, size, color }) => move([...pair(color, step > 0), ...(step === 4 ? eyes() : [])].map((shape) => shape.scale(size, size, size)), step < 2 ? 0 : x, step < 2 ? 0 : z, step === 0 ? 2.2 : -x * 0.7))
  }
}

export const nest: Scene = (rng) => {
  const strands = count(HAIRS, () => ({ start: between(rng, 0, 6.3), radius: between(rng, 0.05, 0.1), rise: between(rng, 0.002, 0.042), color: rng() < 0.8 ? HAIR : 0x3a2616 }))
  const strand = ({ start, radius, rise, color }: (typeof strands)[number]) => strip(color, count(7, (index): [number, number, number] => {
    const angle = start + index * 0.34
    return [Math.sin(angle) * radius, Math.cos(angle) * radius, rise + Math.sin(index * 1.9 + start) * 0.005]
  }), 0.0035).rotateX(-Math.PI / 2)
  const egg = (index: number) => ({ ...around(index, 3, 0.022), turn: index * 2 })
  const eggs = () => count(3, egg).map(({ x, z }) => ball(SHELL, x, 0.02, z, 0.015, 1.25))
  const shells = () => count(3, egg).flatMap(({ x, z, turn }) => move([turned(SHELL, [[0, 0], [0.011, 0.004], [0.0145, 0.014], [0.013, 0.014], [0.0095, 0.006], [0, 0.003]])], x, z, turn, 0.006))
  return (step) => [
    ...strands.slice(0, [6, HAIRS / 2, HAIRS, HAIRS, HAIRS][step]).map(strand),
    ...(step === 2 ? eggs() : []),
    ...(step > 2 ? [...shells(), puddle(BLOOD, 0, 0, 0.03, 0.025, 0.004)] : []),
    ...(step === 4 ? count(8, (index) => drawPrint(HAND, sideOf(index)).scale(0.2, 0.2, 0.2).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(sideOf(index) * 0.016, 0.002, 0.12 + index * 0.028)) : []),
  ]
}

import { clamp } from '../../../../../shared/common/math.ts'
import { type Rng, between, pick } from '../../../../../shared/common/rng.ts'
import { HAND, drawPrint } from '../../../oddities/mishaps/prints.ts'
import { at, rod, slab } from '../../../engine/shapes.ts'
import { BLOOD, BONE, INK, type Light, PAPER, PORCELAIN, type Scene, STEEL, WOOD, around, ball, count, lying, move, puddle, standing, tip } from './pieces.ts'

const CANDLES = 13
const BOOKS = 30
const CLOCKS = 9
const NOTES = 330
const [WAX, FADED, BRASS, SMOKED, BLACK] = [0xb8ab8c, 0x57503f, 0x8a6d2f, 0x2a2622, 0x08080a]
const COVERS = [0x4a1f1c, 0x1f2f45, 0x2c4032, 0x6b5a34, 0x2b2430, 0x7a7466, 0x59351d]

const placeCandles = (rng: Rng) => count(CANDLES, (index) => ({ ...around(index, CANDLES, between(rng, 0.54, 0.62)), height: between(rng, 0.05, 0.17), radius: between(rng, 0.017, 0.028) }))

export const candles: Scene = (rng) => {
  const places = placeCandles(rng)
  const picture = () => [slab(WOOD, -0.09, 0, -0.008, 0.09, 0.23, 0.008), slab(FADED, -0.075, 0.015, 0.008, 0.075, 0.215, 0.0095), ball(BLACK, 0, 0.145, 0.01, 0.03, 1.35, 0.08), ball(BLACK, 0, 0.045, 0.01, 0.064, 0.95, 0.05)]
  const candle = ({ x, z, height, radius }: (typeof places)[number]) => [standing(WAX, x, z, height, radius, radius * 0.94), puddle(WAX, x, z, radius * 2.1, radius * 1.7, 0.003), rod(SMOKED, at(x, height, z), at(x + 0.003, height + 0.012, z), 0.0016, 0.001, 4)]
  return (step) => [...places.flatMap(candle), ...(step > CANDLES ? tip(picture(), 0.01) : picture().map((shape) => shape.rotateX(-0.12)))]
}

export const flames: Light = (rng) => {
  const places = placeCandles(rng)
  return (step) => ({ color: 'warm', shapes: places.slice(Math.min(step, CANDLES)).map(({ x, z, height }) => ball(PAPER, x, height + 0.028, z, 0.0075, 2.6)) })
}

export const books: Scene = (rng) => {
  const spines = count(BOOKS, (index) => {
    const inwards = Math.sqrt(1 - index / (BOOKS + 5))
    const [angle, radius] = [(1 - inwards) * 14.6, inwards * 0.74]
    return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius, thick: between(rng, 0.016, 0.034), tall: between(rng, 0.18, 0.24), cover: pick(rng, COVERS) }
  })
  const book = ({ thick, tall, cover }: (typeof spines)[number]) => [slab(cover, -0.07, 0, -thick / 2, 0.07, tall, thick / 2), slab(PAPER, -0.064, 0.003, -thick / 2 + 0.002, 0.0712, tall + 0.0012, thick / 2 - 0.002)]
  const open = () => [-1, 1].flatMap((side) => [slab(BLACK, side < 0 ? -0.15 : 0, 0, -0.1, side < 0 ? 0 : 0.15, 0.006, 0.1), slab(PAPER, side < 0 ? -0.144 : 0.002, 0.006, -0.095, side < 0 ? -0.002 : 0.144, 0.02, 0.095)])
  return (step) => [
    ...spines.flatMap((spine, index) => {
      const next = spines[index + 1] ?? { x: 0, z: 0 }
      const lean = index < step - 1 ? 1.24 : index < step ? 0.5 : 0
      return move(book(spine).map((shape) => shape.rotateX(lean)), spine.x, spine.z, Math.atan2(next.x - spine.x, next.z - spine.z))
    }),
    ...open(),
    ...(step > BOOKS ? [drawPrint(HAND, 1, BLOOD).rotateX(-Math.PI / 2).translate(0.07, 0.022, 0), puddle(BLOOD, 0.03, 0.05, 0.2, 0.15)] : []),
  ]
}

export const clocks: Scene = (rng) => {
  const times = count(CLOCKS, () => [between(rng, 0, 6.28), between(rng, 0, 6.28)] as const)
  const hand = (turn: number, long: number, width: number) => slab(INK, -width, -0.006, 0.0225, width, long, 0.0245).rotateZ(-turn)
  const clock = ([hour, minute]: readonly [number, number], cover: number) =>
    [
      rod(cover, at(0, 0, -0.022), at(0, 0, 0.02), 0.055, 0.055, 18),
      rod(PORCELAIN, at(0, 0, 0.02), at(0, 0, 0.0215), 0.049, 0.049, 18),
      ...count(12, (index) => slab(INK, -0.0015, 0.038, 0.0215, 0.0015, 0.045, 0.0225).rotateZ(index * 0.5236)),
      hand(hour, 0.024, 0.0022),
      hand(minute, 0.036, 0.0016),
      ...[-1, 1].flatMap((side) => [ball(BRASS, side * 0.032, 0.061, 0, 0.02, 0.8), rod(STEEL, at(side * 0.025, -0.045, 0), at(side * 0.04, -0.066, 0), 0.005, 0.004, 6)]),
      rod(STEEL, at(0, 0.055, 0), at(0, 0.078, 0), 0.003, 0.006, 6),
    ].map((shape) => shape.translate(0, 0.066, 0))
  return (step) =>
    times.flatMap((time, index) => {
      const angle = (index / (CLOCKS - 1) - 0.5) * 2.7
      return move(clock(index < step ? [0, 0] : time, COVERS[index % COVERS.length]!), Math.sin(angle) * 0.55, 0.3 - Math.cos(angle) * 0.55, -angle * 0.8)
    })
}

type Bone = readonly [ax: number, az: number, bx: number, bz: number, radius: number]
const HEAD_AND_BODY: Bone[] = [[0, -0.6, 0, -0.56, 0.1], [0, -0.38, 0, -0.02, 0.15]]
const POSES: Bone[][] = [
  [...HEAD_AND_BODY, [-0.18, -0.4, -0.26, 0.05, 0.045], [0.18, -0.4, 0.26, 0.05, 0.045], [-0.08, 0.05, -0.1, 0.68, 0.06], [0.08, 0.05, 0.1, 0.68, 0.06]],
  [...HEAD_AND_BODY, [-0.18, -0.4, -0.5, -0.56, 0.045], [0.18, -0.4, 0.5, -0.56, 0.045], [-0.08, 0.05, -0.28, 0.64, 0.06], [0.08, 0.05, 0.28, 0.64, 0.06]],
  [...HEAD_AND_BODY, [-0.18, -0.4, -0.42, -0.2, 0.045], [-0.42, -0.2, -0.22, -0.02, 0.045], [0.18, -0.4, 0.36, -0.74, 0.045], [-0.08, 0.05, -0.4, 0.22, 0.06], [-0.4, 0.22, -0.2, 0.5, 0.055], [0.08, 0.05, 0.14, 0.68, 0.06]],
  [],
]

function awayFromBone(x: number, z: number, [ax, az, bx, bz, radius]: Bone) {
  const [alongX, alongZ] = [bx - ax, bz - az]
  const share = clamp(((x - ax) * alongX + (z - az) * alongZ) / (alongX ** 2 + alongZ ** 2), 0, 1)
  return Math.hypot(x - ax - alongX * share, z - az - alongZ * share) - radius
}

export const papers: Scene = (rng) => {
  const notes = count(NOTES, (index) => {
    const { x, z } = around(index * 0.381966, 1, Math.sqrt((index + 1) / NOTES) * 0.86)
    return { x, z, isRed: rng() < 0.4, yaw: between(rng, 0, 3), lift: between(rng, 0.002, 0.009), color: pick(rng, [PAPER, PORCELAIN, BONE]) }
  })
  return (step) => {
    const pose = POSES[step]!
    const isOutside = ({ x, z }: { x: number; z: number }) => pose.every((bone) => awayFromBone(x, z, bone) > 0.03)
    return notes.filter(isOutside).flatMap(({ x, z, isRed, yaw, lift, color }) => [lying(step === 3 && isRed ? BLOOD : color, x, z, 0.085, 0.115, yaw, lift), ...(isRed ? [lying(INK, x, z, 0.05, 0.006, yaw, lift + 0.001)] : [])])
  }
}

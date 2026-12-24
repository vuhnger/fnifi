import { CEILING_HEIGHT } from '../../../../../shared/map/building.ts'
import { type Rng, between, pick } from '../../../../../shared/common/rng.ts'
import { at, rod, slab } from '../../../oddities/pieces/shapes.ts'
import { BLOOD, BONE, INK, type Light, PAPER, type Scene, WOOD, around, ball, count, lying, move, puddle } from './pieces.ts'

const BALLOONS = 7
const [NEEDLES, RIBBON] = [0x16261a, 0x8f7a3c]
const RUBBER = [0x7d1a16, 0x9a8f7c, 0x6b5320, 0x5c1512]
const WRAPPING = [0x5c1512, 0x1d3325, 0x6b5a34, 0x243247, 0x8d8674]
const TREE_HEIGHT = 0.82
const LAYERS = 6
const BULBS = 34

export const balloons: Scene = (rng) => {
  const places = count(BALLOONS, (index) => ({ ...around(index, BALLOONS, index ? between(rng, 0.3, 0.55) : 0), lift: between(rng, 0, 0.05), size: between(rng, 0.14, 0.17), color: pick(rng, RUBBER), hang: between(rng, 0.5, 0.95) }))
  const balloon = ({ x, z, lift, size, color, hang }: (typeof places)[number]) => {
    const y = CEILING_HEIGHT - size * 1.2 - 0.02 - lift
    const end = y - size - hang
    return [...move([ball(color, 0, 0, 0, size, 1.18), rod(color, at(0, -size * 1.24, 0), at(0, -size * 1.12, 0), 0.014, 0.004, 6)], x, z, x * 0.4, y), rod(PAPER, at(x, y - size * 1.2, z), at(x, end, z), 0.0014, 0.0014, 4), slab(BONE, x - 0.007, end - 0.018, z - 0.006, x + 0.007, end, z + 0.006), ...[-1, 1].map((side) => rod(BONE, at(x + side * 0.004, end - 0.016, z), at(x + side * 0.006, end - 0.036, z), 0.004, 0.001, 5))]
  }
  const scraps = ({ x, z, color }: (typeof places)[number], index: number) => count(6, (i) => lying(color, x + Math.sin(i * 2.4 + index) * 0.03 * i, z + Math.cos(i * 2.4 + index) * 0.03 * i, 0.05, 0.03, i, 0.004))
  return (step) => places.flatMap((place, index) => (index > 0 && index <= step * 2 ? scraps(place, index) : balloon(place)))
}

const placeBulbs = (rng: Rng) =>
  count(BULBS, (index) => {
    const share = (index + 0.5) / BULBS
    const { x, z } = around(index * 0.29, 1, (1 - share) * 0.27 + 0.012)
    return { x, z, y: 0.16 + share * (TREE_HEIGHT - 0.2), size: between(rng, 0.007, 0.0095) }
  })

export const fir: Scene = (rng, players) => {
  const gifts = count(players, (index) => ({ ...around(index + 0.4, Math.max(players, 3), between(rng, 0.38, 0.5)), wide: between(rng, 0.06, 0.09), tall: between(rng, 0.07, 0.13), yaw: between(rng, 0, 3), color: WRAPPING[index % WRAPPING.length]! }))
  const layer = (index: number) => {
    const y = 0.12 + (index / LAYERS) * (TREE_HEIGHT - 0.18)
    const radius = 0.31 * (1 - index / (LAYERS + 0.6))
    return [rod(NEEDLES, at(0, y, 0), at(0, y + 0.17, 0), radius * 1.06, 0.015, 11).rotateY(index), ...count(22, (i) => rod(NEEDLES, at(0, y + 0.08, 0), at(Math.sin(i * 0.2856 + index) * radius * (1.14 + (i % 3) * 0.05), y - 0.02 - (i % 2) * 0.015, Math.cos(i * 0.2856 + index) * radius * (1.14 + (i % 3) * 0.05)), 0.024, 0.003, 4))]
  }
  const gift = ({ x, z, wide, tall, yaw, color }: (typeof gifts)[number], isOpen: boolean) => {
    const lid = [slab(color, -wide - 0.004, 0, -wide - 0.004, wide + 0.004, 0.018, wide + 0.004), slab(RIBBON, -0.008, 0.001, -wide - 0.005, 0.008, 0.02, wide + 0.005)]
    const box = [slab(color, -wide, 0, -wide, wide, tall, wide), slab(RIBBON, -0.008, 0, -wide - 0.001, 0.008, tall + 0.0005, wide + 0.001), slab(RIBBON, -wide - 0.001, 0, -0.008, wide + 0.001, tall + 0.0005, 0.008)]
    if (!isOpen) return move([...box, ...lid.map((shape) => shape.translate(0, tall, 0))], x, z, yaw)
    return move([...box, lying(BLOOD, 0, 0, wide * 1.8, wide * 1.8, 0, tall + 0.002), puddle(BLOOD, wide, 0.02, wide * 1.5, wide), ...lid.map((shape) => shape.rotateZ(1.1).translate(wide + 0.05, 0.06, 0))], x, z, yaw)
  }
  return (step) => [rod(WOOD, at(0, 0, 0), at(0, 0.2, 0), 0.02, 0.018, 8), rod(INK, at(0, 0, 0), at(0, 0.05, 0), 0.09, 0.07, 10), ...count(LAYERS, layer).flat(), ...gifts.flatMap((place) => gift(place, step === 3))]
}

export const bulbs: Light = (rng) => {
  const places = placeBulbs(rng)
  return (step) => ({ color: step > 1 ? 'red' : 'warm', shapes: step === 1 ? [] : places.map(({ x, y, z, size }) => ball(PAPER, x, y, z, size, 1.4)) })
}

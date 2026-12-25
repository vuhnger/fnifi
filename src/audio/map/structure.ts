import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, finish, hum, level, mix, type Recipe, saturate, shape, strike, swell, tape, wander } from '../engine/dsp.ts'
import { corridor, friction, hall } from '../engine/materials.ts'

export const metalMoan: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 3.6, 4.4)
  const base = between(rng, 118, 168)
  const bend = wander(rng, seconds, 0.9)
  const out = tape(rate, seconds + 0.3)
  for (const ratio of [1, 1.51, 2.27, 3.14, 4.42, 5.9]) {
    const stroke = wander(rng, seconds, 2.2)
    const peak = between(rng, 0.3, 0.7) * seconds
    const layer = tape(rate, seconds)
    for (const beating of [1, 1.017]) hum(layer, rate, (t) => base * ratio * beating * (1 + 0.09 * bend(t)), [1, 0.15], 0.5, rng())
    mix(out, shape(layer, rate, (t) => swell(t, 0, peak, seconds) * (0.55 + 0.45 * stroke(t))), 1 / ratio ** 0.35)
  }
  return finish(echo(saturate(out, 0.8), rate, hall), rate, 0.85)
}

export const scratching: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 3)
  let time = 0.02
  const claw = (seconds: number, gain: number) => {
    const board = between(rng, 420, 560)
    const stroke = friction(rate, rng, seconds, 60, 190, [[board, 5, 1], [board * 2.4, 7, 0.8], [board * 4.6, 8, 0.4]])
    mix(out, shape(level(stroke, 1), rate, (t) => swell(t, 0, seconds * 0.3, seconds)), gain, Math.round(time * rate))
    strike(out, rate, time, gain * 0.09, [[between(rng, 88, 110), 0.04, 1]])
    time += seconds
  }
  for (let stroke = 0; stroke < 5; stroke++) {
    claw(between(rng, 0.13, 0.22), between(rng, 0.6, 1))
    time += between(rng, 0.02, 0.09)
  }
  time += between(rng, 0.35, 0.6)
  claw(0.75, 1)
  return finish(echo(saturate(out, 1.6), rate, corridor), rate, 0.85)
}

import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, ramp, type Recipe, shape, strike, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { friction, hall } from '../engine/materials.ts'

export const longStep: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 0.8
  const out = tape(rate, seconds + 0.2)
  strike(out, rate, 0.004, 1, [[between(rng, 46, 54), 0.13, 1.5], [between(rng, 88, 104), 0.06, 0.9], [between(rng, 230, 290), 0.02, 0.4]])
  puff(out, rate, rng, 0.004, 0.05, 0.8, 340, 0.7)
  mix(out, friction(rate, rng, 0.55, 26, 70, [[310, 9, 1], [740, 12, 0.6]]), 0.9, Math.round(0.12 * rate))
  const catches = wander(rng, seconds, 55)
  const nails = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0.16, 0.3) * (1 - ramp(t, 0.45, seconds)) * Math.max(0, catches(t)))
  mix(out, filter(nails, rate, 'band', (t) => 2300 - 900 * t, { q: 4 }), 0.75)
  return finish(echo(out, rate, hall), rate, 0.9)
}

export const knuckles: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1)
  for (const time of [0.01, 0.3, 0.64]) {
    const force = between(rng, 0.7, 1)
    strike(out, rate, time, force, [[between(rng, 150, 175), 0.05, 1], [between(rng, 390, 440), 0.022, 0.7], [between(rng, 980, 1150), 0.008, 0.4]])
    puff(out, rate, rng, time, 0.01, force * 0.7, 1500, 0.8)
  }
  return finish(echo(out, rate, hall), rate, 0.85)
}

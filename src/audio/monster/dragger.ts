import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { corridor } from '../engine/materials.ts'

export const haul: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.42, 0.5)
  const out = tape(rate, seconds + 0.15)
  strike(out, rate, 0.004, 1, [[between(rng, 165, 205), 0.02, 1], [between(rng, 70, 84), 0.05, 1.1]])
  puff(out, rate, rng, 0.004, 0.028, 1.5, 1250, 0.7)
  const weave = wander(rng, seconds, 46)
  const cloth = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0.05, 0.16, seconds) * (0.6 + 0.4 * weave(t)))
  mix(out, filter(cloth.slice(), rate, 'band', (t) => 480 + 900 * t, { q: 1.1 }), 1.5)
  mix(out, filter(cloth, rate, 'band', 2700, { q: 0.8 }), 0.35)
  return finish(saturate(echo(out, rate, corridor), 1.4), rate, 0.9)
}

export const rattle: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 0.95
  const out = tape(rate, seconds + 0.1)
  const air = shape(whiteNoise(rate, seconds, rng), rate, (t) => 0.5 * swell(t, 0, 0.3, seconds))
  mix(out, filter(air, rate, 'band', (t) => 900 - 350 * t, { q: 1.6 }), 0.8)
  for (let time = 0.04; time < seconds - 0.1; time += between(rng, 0.026, 0.05) * (1 + time)) {
    strike(out, rate, time, between(rng, 0.3, 0.8), [[between(rng, 240, 320), 0.012, 1], [between(rng, 800, 1100), 0.005, 0.7]])
  }
  return finish(echo(out, rate, corridor), rate, 0.8)
}

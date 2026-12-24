import { between, createRng } from '../../../shared/common/rng.ts'
import { type Recipe, filter, finish, mix, shape, strike, tape, whiteNoise } from '../engine/dsp.ts'

export const surfacing: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.4
  const out = tape(rate, seconds)
  const swell = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 240 + 520 * Math.exp(-((t - 0.7) ** 2) * 5))
  shape(swell, rate, (t) => Math.min(1, t / 0.6) * Math.exp(-Math.max(0, t - 0.6) * 1.7))
  mix(out, swell, 0.7)
  for (let i = 0; i < 26; i++) {
    const time = 0.5 + rng() ** 1.6 * 2.6
    const size = rng()
    strike(out, rate, time, between(rng, 0.08, 0.3) * (1.2 - time * 0.25), [[1700 - size * 1200, 0.014 + size * 0.04, 1]])
  }
  return finish(out, rate, 0.7)
}

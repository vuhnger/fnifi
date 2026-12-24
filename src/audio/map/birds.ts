import { TAU } from '../../../shared/common/math.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import { type Recipe, bow, filter, finish, mix, saturate, shape, tape, whiteNoise } from '../engine/dsp.ts'

export const squawk: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const pulses = 3 + Math.floor(rng() * 3)
  const beat = between(rng, 0.17, 0.23)
  const seconds = pulses * beat + 0.25
  const base = between(rng, 165, 215)
  const voice = bow(tape(rate, seconds), rate, (t) => base * (1 + 0.25 * Math.sin((Math.PI * (t % beat)) / beat) + 0.05 * Math.sin(TAU * 31 * t)))
  mix(voice, whiteNoise(rate, seconds, rng), 0.35)
  shape(voice, rate, (t) => (t < pulses * beat ? Math.sin((Math.PI * (t % beat)) / beat) ** 1.5 * (0.55 + (0.45 * t) / seconds) : 0))
  const throat = filter(voice.slice(), rate, 'band', 820, { q: 3 })
  mix(throat, filter(voice, rate, 'band', 1750, { q: 4 }), 0.6)
  return finish(saturate(throat, 2), rate, 0.6)
}

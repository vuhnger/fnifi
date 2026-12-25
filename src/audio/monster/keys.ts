import { between, createRng } from '../../../shared/common/rng.ts'
import { filter, finish, mix, type Recipe, saturate, strike, tape } from '../engine/dsp.ts'
import { babble, speak } from './voice.ts'

const KEYS_SECONDS = 0.7
const COUNT_SECONDS = 1.8
const COUNT_PITCH = 88

export const keys: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, KEYS_SECONDS)
  const ring = Array.from({ length: 6 }, () => between(rng, 2300, 5200))
  let time = 0.003
  while (time < KEYS_SECONDS * 0.55) {
    const pitch = ring[Math.floor(rng() * ring.length)]
    strike(out, rate, time, between(rng, 0.25, 1) * (1 - time), [[pitch, 0.05, 1], [pitch * 1.47, 0.03, 0.6], [pitch * 2.09, 0.016, 0.35], [between(rng, 700, 950), 0.008, 0.5]])
    time += between(rng, 0.012, 0.075)
  }
  return finish(out, rate, 0.7)
}

export const counting: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, COUNT_SECONDS)
  const beat = COUNT_SECONDS / 4
  for (let word = 0; word < 4; word++) {
    const spoken = speak(rate, rng, babble(rng, beat * 0.55, 0.14, 6), { pitch: (t) => COUNT_PITCH - 9 * t, voicing: 1, air: 0.45, rough: 0.4, size: 0.88, slur: 0.04 })
    mix(out, spoken.subarray(0, Math.round(beat * rate)), 1, Math.round(word * beat * rate))
  }
  return finish(saturate(filter(out, rate, 'low', 900), 0.6), rate, 0.8)
}

import { between, createRng } from '../../../shared/common/rng.ts'
import { filter, finish, mix, ramp, type Recipe, saturate, shape, strike, tape } from '../engine/dsp.ts'
import { hugeHall } from '../monster/throats.ts'
import { babble, consonant, speak, vowel } from '../monster/voice.ts'

export const hello: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const base = between(rng, 165, 225)
  const words = [{ ...vowel('ae', 0.08, 0), breath: 1.2 }, vowel('ae', 0.1), ...consonant('l', rng), vowel('o', 0.24), vowel('u', 0.14, 0.7)]
  const call = (pitch: number, size: number, rough: number) => speak(rate, rng, words, { pitch: (t) => pitch * (0.92 + 0.36 * ramp(t, 0.2, 0.6)), voicing: 1, air: 0.5, rough, size, slur: 0.035 })
  const out = tape(rate, 2.4)
  mix(out, call(base, 1.08, 0.1))
  const again = Math.round(between(rng, 1, 1.15) * rate)
  mix(out, call(base, 1.08, 0.25), 0.9, again)
  mix(out, call(base * 0.47, 0.8, 0.8), 0.9, again + Math.round(0.03 * rate))
  return finish(hugeHall(out, rate), rate, 0.85)
}

export const murmur: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.4
  const crowd = tape(rate, seconds + 0.6)
  for (let person = 0; person < 8; person++) {
    const pitch = between(rng, 88, 215)
    const talk = speak(rate, rng, babble(rng, seconds, between(rng, 0.15, 0.22), 6), { pitch: (t) => pitch * (1 + 0.12 * Math.sin(t * 3 + person)), voicing: 1, air: 0.4, rough: 0.15, size: between(rng, 0.85, 1.15), slur: 0.05 })
    mix(crowd, talk, between(rng, 0.4, 1))
  }
  shape(crowd, rate, (t) => ramp(t, 0, 0.9) * (1 - ramp(t, seconds - 0.25, seconds - 0.2)))
  return finish(hugeHall(filter(crowd, rate, 'low', 1900), rate), rate, 0.8)
}

export const announcement: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.9
  const out = tape(rate, seconds + 2)
  const chime = between(rng, 560, 640)
  for (const [note, ratio] of [1, 0.79, 0.63].entries()) strike(out, rate, 0.01 + note * 0.38, 0.5, [[chime * ratio, 0.22, 1], [chime * ratio * 1.013, 0.22, 0.8], [chime * ratio * 2.02, 0.1, 0.3]])
  const slump = (t: number) => 1 - 0.55 * ramp(t, seconds * 0.6, seconds) ** 2
  mix(out, speak(rate, rng, babble(rng, seconds, 0.17, 6), { pitch: (t) => 205 * slump(t) * (1 + 0.1 * Math.sin(t * 5)), voicing: 1, air: 0.2, rough: 0.1, size: 1.02, slur: 0.04 }), 1.2, Math.round(1.3 * rate))
  saturate(filter(filter(out, rate, 'high', 420), rate, 'low', 2600), 3)
  return finish(hugeHall(out, rate), rate, 0.8)
}

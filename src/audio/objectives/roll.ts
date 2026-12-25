import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, type Recipe, saturate, tape } from '../engine/dsp.ts'
import { hall } from '../engine/materials.ts'
import { babble, speak, vowel } from '../monster/voice.ts'

export const rollName: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const phones = babble(rng, between(rng, 0.3, 0.36), 0.17, 9)
  const seconds = phones.reduce((sum, phone) => sum + phone.seconds, 0)
  const dry = speak(rate, rng, phones, { pitch: (time) => 112 - (22 * time) / seconds, voicing: 1, air: 0.4, rough: 0.16, size: 0.9, slur: 0.034 })
  const out = tape(rate, seconds + 0.05)
  mix(out, saturate(filter(dry, rate, 'high', 190), 0.5))
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const rollAnswer: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const phones = [{ ...vowel('i', 0.1, 0), breath: 1.4 }, vowel('i', 0.17, 0.6), vowel('ae', 0.24, 0.5)]
  const child = speak(rate, rng, phones, { pitch: (time) => 268 - time * 120, voicing: 0.8, air: 0.9, rough: 0.12, size: 1.14, slur: 0.05 })
  const under = speak(rate, rng, phones, { pitch: (time) => 71 - time * 20, voicing: 1, air: 0.5, rough: 0.5, size: 0.84, slur: 0.06 })
  const out = tape(rate, child.length / rate + 0.05)
  mix(out, child)
  mix(out, under, 0.4, Math.round(rate * 0.045))
  return finish(echo(out, rate, hall), rate, 0.85)
}

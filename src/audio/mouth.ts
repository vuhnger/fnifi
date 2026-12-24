import { between, createRng } from '../../shared/rng.ts'
import { echo, filter, finish, mix, type Recipe, saturate, shape, strike, swell, tape, whiteNoise } from './dsp.ts'
import { room } from './materials.ts'
import { pause, type Phone, speak, vowel } from './voice.ts'

export const sniff: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.9)
  for (let draw = 0; draw < 4; draw++) {
    const length = between(rng, 0.2, 0.32)
    const air = shape(whiteNoise(rate, length, rng), rate, (t) => swell(t, 0, length * 0.7, length) ** 1.4 * (1 + 0.35 * Math.sin(t * between(rng, 150, 151))))
    const start = Math.round((0.06 + draw * 0.625 + rng() * 0.05) * rate)
    mix(out, filter(air.slice(), rate, 'band', (t) => 1500 + 3600 * t, { q: 1.6 }), 1, start)
    mix(out, filter(air, rate, 'band', 520, { q: 2.4 }), 0.6, start)
  }
  return finish(echo(out, rate, room), rate, 0.75)
}

export const chuckle: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const beats = 8 + Math.floor(rng() * 4)
  const base = between(rng, 92, 112)
  const phones: Phone[] = []
  for (let beat = 0; beat < beats; beat++) {
    const fading = 1 - (0.6 * beat) / beats
    phones.push({ ...pause(between(rng, 0.07, 0.1)), breath: 0.9 * fading, formants: [620, 1300, 2500] }, vowel(beat % 3 ? 'ae' : 'a', between(rng, 0.07, 0.11), fading))
  }
  phones.push({ ...pause(0.45), breath: 1.1, formants: [560, 1700, 2800] })
  const seconds = phones.reduce((sum, phone) => sum + phone.seconds, 0)
  const dry = speak(rate, rng, phones, { pitch: (t) => base * (1.3 - (0.5 * t) / seconds), voicing: 0.8, air: 1.2, rough: 0.6, size: 0.86, slur: 0.016 })
  const out = tape(rate, seconds + 0.3)
  mix(out, dry)
  mix(out, filter(dry.slice(), rate, 'low', 240), 0.6)
  return finish(echo(saturate(out, 1.1), rate, room), rate, 0.85)
}

export const teeth: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.5)
  for (let time = 0.02; time < 2.1; time += between(rng, 0.075, 0.105)) {
    const bone = between(rng, 1900, 2700)
    strike(out, rate, time, between(rng, 0.4, 1), [[bone, 0.006, 1], [bone * 1.83, 0.004, 0.6], [410, 0.009, 0.5]])
  }
  return finish(echo(out, rate, room), rate, 0.8)
}

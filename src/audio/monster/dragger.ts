import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { corridor, friction } from '../engine/materials.ts'
import { replay } from '../engine/takes.ts'
import { bubble } from './creature.ts'
import { babble, speak } from './voice.ts'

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

export const nailScrape: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.9, 1.15)
  const out = tape(rate, seconds + 0.25)
  for (let finger = 0; finger < 4; finger++) {
    const squeal = between(rng, 1900, 3400)
    mix(out, friction(rate, rng, seconds, 70, 210, [[squeal, 16, 1], [squeal * 1.52, 18, 0.6], [620, 5, 0.5]]), between(rng, 0.5, 1), Math.round(finger * 0.035 * rate))
  }
  shape(out, rate, (t) => swell(t, 0, seconds * 0.8, seconds + 0.12) ** 0.6)
  return finish(echo(saturate(out, 1.8), rate, corridor), rate, 0.85)
}

export const gurgle: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.5, 1.9)
  const flood = wander(rng, seconds + 1, 19)
  const words = speak(rate, rng, babble(rng, seconds, 0.2, 5), { pitch: (t) => 118 - 26 * t, voicing: 1, air: 0.8, rough: 0.8, size: 0.88, slur: 0.05 })
  const out = tape(rate, words.length / rate + 0.35)
  mix(out, shape(words, rate, (t) => 0.15 + 0.85 * ramp(flood(t), -0.4, 0.3)))
  for (let i = 0; i < 26; i++) bubble(out, rate, rng, between(rng, 0.02, seconds), between(rng, 0.25, 0.9))
  return finish(echo(saturate(filter(out, rate, 'low', 2100), 1.5), rate, corridor), rate, 0.9)
}

export const whimper: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const speed = between(rng, 0.84, 0.94)
  const take = seed % 2 ? 'sobbed' : 'sobbing'
  const sob = replay(take, speed, { endSpeed: speed * 0.72, flutter: 0.07 })(rate, rng)
  const seconds = sob.length / rate
  const out = tape(rate, seconds + 0.3)
  mix(mix(out, sob), replay(take, speed * 0.5, { flutter: 0.1 })(rate, rng).slice(0, sob.length), 0.45)
  shape(out, rate, (t) => 1 - ramp(t, seconds - 0.3, seconds))
  return finish(echo(saturate(out, 1.3), rate, corridor), rate, 0.9)
}

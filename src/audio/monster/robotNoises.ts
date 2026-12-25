import { between, createRng } from '../../../shared/common/rng.ts'
import { bow, cyclic, drift, filter, finish, finishLoop, hum, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import { babble, speak } from './voice.ts'

const SERVO_SECONDS = 0.4
const NUMBER_SECONDS = 0.42
const MONOTONE = 104
const HELD_SAMPLES_PER_SECOND = 5200
const DRIVE_SECONDS = 0.6
const GEAR_HERTZ = 310

export const servo: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, SERVO_SECONDS)
  const [low, high] = [between(rng, 380, 460), between(rng, 720, 900)]
  bow(out, rate, (t) => low + (high - low) * swell(t, 0, 0.12, SERVO_SECONDS), 0.5, rng())
  mix(out, filter(whiteNoise(rate, SERVO_SECONDS, rng), rate, 'band', (t) => 1500 + 1800 * ramp(t, 0, 0.12), { q: 3 }), 0.5)
  const moving = shape(out, rate, (t) => swell(t, 0, 0.03, SERVO_SECONDS * 0.85))
  strike(moving, rate, SERVO_SECONDS * 0.8, 0.5, [[240, 0.02, 1], [1130, 0.012, 0.6]])
  return finish(saturate(moving, 1.6), rate, 0.7)
}

export const counting: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const spoken = speak(rate, rng, babble(rng, NUMBER_SECONDS * 0.6, 0.14, 6), { pitch: () => MONOTONE, voicing: 1, air: 0.1, rough: 0, size: 0.94, slur: 0.01 }).slice(0, Math.round(NUMBER_SECONDS * rate))
  const hold = Math.max(1, Math.round(rate / HELD_SAMPLES_PER_SECOND))
  const stepped = spoken.map((_, i) => spoken[i - (i % hold)])
  return finish(saturate(filter(stepped, rate, 'band', 1100, { q: 0.6 }), 2), rate, 0.8)
}

export const robotDrive: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const wobble = drift(rng, DRIVE_SECONDS, 4)
  const out = hum(tape(rate, DRIVE_SECONDS), rate, cyclic(GEAR_HERTZ, DRIVE_SECONDS), [0.3, 0.16, 0.05, 0.08], 0.6)
  mix(out, hum(tape(rate, DRIVE_SECONDS), rate, cyclic(GEAR_HERTZ * 1.51, DRIVE_SECONDS), [0.14, 0.05], 0.6))
  mix(out, filter(whiteNoise(rate, DRIVE_SECONDS, rng), rate, 'band', 170, { q: 0.7, loop: true }), 1.6)
  const rolling = shape(out, rate, (t) => 1 + wobble(t) * 0.3)
  puff(rolling, rate, rng, 0.05, 0.03, 0.5, between(rng, 220, 420), 1.4, true)
  return finishLoop(rolling, rate, 0.7)
}

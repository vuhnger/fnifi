import { between, createRng } from '../../../shared/common/rng.ts'
import { TAU } from '../../../shared/common/math.ts'
import { drift, echo, filter, finish, finishLoop, hum, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import { smallHall } from '../engine/materials.ts'

export const breaker: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.5)
  strike(out, rate, 0.004, 0.4, [[720, 0.02, 1], [1630, 0.012, 0.7]])
  strike(out, rate, 0.09, 1.5, [[52, 0.12, 1], [97, 0.09, 0.9], [243, 0.06, 0.7], [611, 0.07, 0.5], [1370, 0.04, 0.4], [2650, 0.02, 0.3]])
  puff(out, rate, rng, 0.09, 0.04, 2, 1300, 0.6)
  const arc = hum(tape(rate, 0.2), rate, 100, [1, 0.8, 0.9, 0.7, 0.8, 0.6, 0.7, 0.5, 0.6, 0.5])
  mix(arc, whiteNoise(rate, 0.2, rng), 1.2)
  mix(out, filter(shape(arc, rate, (t) => Math.exp(-t * 18)), rate, 'high', 900), 0.35, Math.round(rate * 0.1))
  strike(out, rate, 0.15, 0.3, [[243, 0.05, 1], [1370, 0.03, 0.5]])
  return finish(saturate(echo(out, rate, smallHall), 1.7), rate, 0.95)
}

const mains = [0.5, 1, 0.35, 0.7, 0.2, 0.45, 0.15, 0.3, 0.1, 0.2] as const

export const powerDown: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4.6
  const fall = (t: number) => Math.exp(-t * 0.85)
  const out = hum(tape(rate, seconds), rate, (t) => 12 + 88 * fall(t), mains, 0.5)
  hum(out, rate, (t) => 20 + 460 * fall(t * 1.15), [0.25, 0.1, 0.06])
  shape(out, rate, (t) => Math.min(1, t / 0.01) * (1 - ramp(t, 0.2, seconds)) ** 1.5)
  const air = shape(whiteNoise(rate, seconds, rng), rate, (t) => Math.min(1, t / 0.01) * fall(t * 1.4))
  mix(out, filter(air, rate, 'low', (t) => 90 + 1700 * fall(t * 1.3)), 0.7)
  strike(out, rate, 0.003, 1.3, [[41, 0.22, 1], [63, 0.17, 0.8], [130, 0.08, 0.5]])
  for (let tick = 0; tick < 9; tick++) strike(out, rate, 0.5 + rng() * 3.4, between(rng, 0.03, 0.1), [[between(rng, 2800, 4300), 0.02, 1], [between(rng, 5200, 7600), 0.012, 0.7]])
  return finish(saturate(echo(out, rate, smallHall), 1.5), rate, 0.9)
}

export const powerUp: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.4
  const rise = (t: number) => 1 - Math.exp(-t * 2.4)
  const out = hum(tape(rate, seconds), rate, (t) => 18 + 82 * rise(t), mains, 0.4)
  hum(out, rate, (t) => 60 + 330 * rise(t), [0.16, 0.06, 0.04])
  shape(out, rate, (t) => ramp(t, 0, 0.5) * (1 - ramp(t, 1.8, seconds)))
  strike(out, rate, 0.003, 1.2, [[55, 0.14, 1], [102, 0.09, 0.8], [260, 0.05, 0.6], [1370, 0.03, 0.3]])
  for (let tube = 0; tube < 14; tube++) {
    const time = 0.35 + rng() ** 1.4 * 2
    const length = between(rng, 0.03, 0.09)
    strike(out, rate, time, between(rng, 0.12, 0.3), [[between(rng, 2500, 3600), 0.03, 1], [between(rng, 4900, 7000), 0.02, 0.7]])
    const flash = hum(tape(rate, length), rate, 100, [0.2, 0.6, 0.3, 0.8, 0.3, 0.8, 0.2, 0.7, 0.2, 0.6])
    mix(out, shape(flash, rate, (t) => swell(t, 0, 0.004, length)), 0.09, Math.round(time * rate))
  }
  return finish(echo(out, rate, smallHall), rate, 0.85)
}

export const lampBuzz: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4
  const flutter = drift(rng, seconds, 9)
  const out = hum(tape(rate, seconds), rate, 100, [0.5, 0.2, 0.25, 0.34, 0.16, 0.3, 0.12, 0.26, 0.1, 0.22, 0.08, 0.2, 0.07, 0.16, 0.05, 0.13])
  const gas = shape(whiteNoise(rate, seconds, rng), rate, (t) => Math.sin(TAU * 50 * t) ** 8)
  mix(out, filter(gas, rate, 'high', 2600, { loop: true }), 0.35)
  shape(out, rate, (t) => 0.75 + flutter(t) * 0.35)
  return finishLoop(filter(out, rate, 'high', 260, { loop: true }), rate, 0.6)
}

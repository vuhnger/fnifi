import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { room } from '../engine/materials.ts'

export const stab: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.7)
  puff(out, rate, rng, 0.003, 0.012, 0.5, between(rng, 3000, 4200), 0.8)
  strike(out, rate, 0.006, 1.3, [[between(rng, 68, 84), 0.05, 1], [between(rng, 150, 190), 0.03, 0.7], [between(rng, 310, 380), 0.014, 0.4]])
  puff(out, rate, rng, 0.012, 0.06, 1.6, between(rng, 620, 880), 1.4)
  const suck = between(rng, 0.17, 0.22)
  const grip = wander(rng, 0.4, 60)
  const wet = filter(whiteNoise(rate, 0.24, rng), rate, 'band', (t) => 500 + 3800 * t, { q: 2.4 })
  mix(out, shape(wet, rate, (t) => swell(t, 0, 0.13, 0.24) * Math.max(0.05, 0.4 + grip(t))), 1.5, Math.round(suck * rate))
  for (let drop = 0; drop < 4; drop++) puff(out, rate, rng, suck + between(rng, 0.12, 0.34), 0.008, between(rng, 0.15, 0.4), between(rng, 900, 2100), 5)
  return finish(saturate(echo(out, rate, room), 1.6), rate, 0.95)
}

export const tearing: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.25
  const out = tape(rate, seconds + 0.3)
  let time = 0.01
  while (time < seconds) {
    const force = swell(time, 0, 0.3, seconds + 0.2)
    puff(out, rate, rng, time, between(rng, 0.004, 0.011), force * between(rng, 0.3, 1), between(rng, 1300, 3600), 1.2)
    if (rng() < 0.16) strike(out, rate, time, force * 0.6, [[between(rng, 130, 240), 0.02, 1]])
    time += between(rng, 0.007, 0.024)
  }
  const slide = wander(rng, seconds, 17)
  const wet = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 700 + 260 * slide(t), { q: 2 })
  mix(out, shape(wet, rate, (t) => ramp(t, 0, 0.12) * (1 - ramp(t, seconds - 0.25, seconds)) * Math.max(0.08, 0.35 + slide(t))), 1.5)
  return finish(saturate(echo(out, rate, room), 1.4), rate, 0.9)
}

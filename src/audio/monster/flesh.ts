import { TAU } from '../../../shared/common/math.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, hum, level, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { friction, room } from '../engine/materials.ts'
import { pickTake, replay } from '../engine/takes.ts'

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

export const boneSaw: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 0.42
  const out = tape(rate, seconds + 0.06)
  const [push, pull] = [friction(rate, rng, seconds / 2, 260, 520, [[between(rng, 720, 860), 9, 1], [between(rng, 1650, 1950), 12, 0.8], [3200, 10, 0.4]]), friction(rate, rng, seconds / 2, 200, 430, [[between(rng, 600, 700), 9, 1], [between(rng, 1400, 1600), 12, 0.6]])]
  mix(out, shape(push, rate, (t) => swell(t, 0, 0.1, seconds / 2)), 1)
  mix(out, shape(pull, rate, (t) => swell(t, 0, 0.12, seconds / 2)), 0.7, Math.round((seconds / 2) * rate))
  const wet = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 700 + 900 * t, { q: 1.8 })
  mix(out, shape(wet, rate, (t) => 0.4 + 0.6 * Math.abs(Math.sin((t * TAU) / seconds))), 0.35)
  return finish(saturate(echo(out, rate, room), 1.8), rate, 0.9)
}

export const grinding: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.1
  const out = hum(tape(rate, seconds), rate, (t) => 47 + 1.5 * Math.sin(t * 5.2), [0.5, 0.4, 0.3, 0.32, 0.18, 0.2, 0.1, 0.12], 0.5)
  const chew = wander(rng, seconds, 9)
  const wet = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 620 + 260 * chew(t), { q: 1.7 })
  mix(out, shape(wet, rate, (t) => Math.max(0.1, 0.45 + chew(t))), 1.2)
  for (let time = 0.05; time < seconds - 0.15; time += between(rng, 0.04, 0.2)) {
    const force = between(rng, 0.2, 0.9)
    strike(out, rate, time, force, [[between(rng, 260, 420), 0.016, 1], [between(rng, 900, 1500), 0.007, 0.8]])
    puff(out, rate, rng, time, 0.012, force * 1.2, between(rng, 1400, 2800), 1.2)
  }
  shape(out, rate, (t) => ramp(t, 0, 0.2) * (1 - ramp(t, seconds - 0.2, seconds)))
  return finish(saturate(out, 1.8), rate, 0.9)
}

export const feast: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['chewed', 'gnawed', 'gulped'])
  const speed = between(rng, 0.8, 0.88)
  const out = replay(take, speed)(rate, rng)
  mix(out, filter(replay(take, speed * 0.55)(rate, rng), rate, 'low', 420), 0.7)
  mix(out, replay('gristle', speed)(rate, rng), 0.4)
  return finish(saturate(level(echo(filter(out, rate, 'low', 5200), rate, room), 1), 4), rate, 0.95)
}

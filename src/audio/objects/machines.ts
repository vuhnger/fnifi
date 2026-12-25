import { between, createRng } from '../../../shared/common/rng.ts'
import { cyclic, drift, echo, filter, finish, finishLoop, hum, mix, type Mode, ramp, type Recipe, saturate, shape, strike, tape, whiteNoise } from '../engine/dsp.ts'
import { smallHall, strikeRatchet } from '../engine/materials.ts'

export const robot: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4
  const wobble = drift(rng, seconds, 2)
  const motor = cyclic(196, seconds)
  const out = hum(tape(rate, seconds), rate, (t) => motor * (1 + wobble(t) * 0.012), [0.05, 0.035, 0.03, 0.012, 0.02, 0.006], 1)
  const suction = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 1150 + wobble(t) * 160, { q: 0.8, loop: true })
  mix(out, suction, 0.11)
  strikeRatchet(out, rate, rng, 66, 0.42, [[2700, 0.007, 1], [4050, 0.004, 0.7], [840, 0.014, 0.45]], 4)
  return finishLoop(out, rate, 0.7)
}

export const phone: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 3)
  const gongs: Mode[][] = [1065, 1322].map((base) => [[base, 0.36, 1], [base * 1.004, 0.3, 0.6], [base * 2.72, 0.2, 0.7], [base * 4.9, 0.09, 0.4], [base * 0.49, 0.1, 0.3]])
  for (let hit = 0; hit < 46; hit++) {
    const time = 0.005 + hit / 40 + between(rng, 0, 0.003)
    strike(out, rate, time, between(rng, 0.45, 0.62), gongs[hit % 2])
    strike(out, rate, time, 0.3, [[340, 0.012, 1], [1900, 0.004, 0.6]])
  }
  return finish(saturate(echo(out, rate, smallHall), 1.3), rate, 0.8)
}

export const projector: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 950, { q: 0.6, loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', 2700, { q: 1.4, loop: true }), 0.35)
  const beat = drift(rng, seconds, 4)
  shape(out, rate, (t) => 0.45 + beat(t) * 0.05)
  hum(out, rate, cyclic(183, seconds), [0.09, 0.05, 0.07, 0.02, 0.02])
  hum(out, rate, cyclic(3910, seconds), [0.012])
  return finishLoop(out, rate, 0.6)
}

export const coffee: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4.2
  const run = (t: number) => ramp(t, 0.02, 0.18) * (1 - ramp(t, 3, 3.6))
  const speed = (t: number) => 0.3 + 0.7 * run(t)
  const strain = drift(rng, seconds, 11)
  const motor = hum(tape(rate, seconds), rate, (t) => 143 * speed(t) * (1 + strain(t) * 0.03), [0.6, 0.5, 0.3, 0.45, 0.2, 0.3, 0.15, 0.2])
  const out = shape(saturate(motor, 3), rate, (t) => run(t) * 0.3)
  const burr = shape(whiteNoise(rate, seconds, rng), rate, (t) => run(t) * (0.7 + strain(t) * 0.5))
  mix(out, filter(burr, rate, 'band', (t) => 1500 + 900 * speed(t), { q: 0.7 }), 0.55)
  for (let bean = 0; bean < 120; bean++) {
    const time = 0.12 + rng() * 3
    strike(out, rate, time, between(rng, 0.1, 0.5) * run(time), [[between(rng, 700, 1500), 0.008, 1], [between(rng, 2500, 5200), 0.004, 0.9]])
  }
  for (const drip of [3.66, 3.9]) strike(out, rate, drip, 0.12, [[870, 0.02, 1], [1310, 0.014, 0.6]])
  return finish(saturate(echo(out, rate, smallHall), 1.4), rate, 0.85)
}

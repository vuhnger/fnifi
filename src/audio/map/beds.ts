import { between, createRng } from '../../../shared/common/rng.ts'
import { cyclic, drift, filter, finishLoop, hum, mix, type Recipe, shape, strike, tape, whiteNoise } from '../engine/dsp.ts'

export const fridges: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 9
  const load = drift(rng, seconds, 3)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 190 + load(t) * 60, { loop: true })
  hum(out, rate, cyclic(49.5, seconds), [0.22, 0.12, 0.09, 0.03])
  hum(out, rate, cyclic(50.2, seconds), [0.14, 0.08, 0.05])
  for (let rattle = 0; rattle < 14; rattle++) strike(out, rate, 6.1 + rattle * 0.055, 0.12 * (1 - rattle / 16), [[940, 0.03, 1], [2350, 0.02, 0.5]], true)
  return finishLoop(out, rate, 0.7)
}

export const fans: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 8
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 620, { q: 0.6, loop: true })
  for (const pitch of [212, 219, 233]) hum(out, rate, cyclic(pitch, seconds), [0.05, 0.02, 0.012])
  hum(out, rate, cyclic(5120, seconds), [0.012])
  for (let seek = 0; seek < 22; seek++) strike(out, rate, between(rng, 2, 3.4), between(rng, 0.05, 0.16), [[1750, 0.006, 1], [3100, 0.004, 0.6]], true)
  return finishLoop(out, rate, 0.6)
}

export const clocks: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 12
  const out = tape(rate, seconds)
  for (const [late, gain, pitch] of [[0, 1, 2100], [0.31, 0.4, 2600], [0.47, 0.22, 1700]]) {
    for (let second = 0; second < seconds; second++) strike(out, rate, second + late + between(rng, 0, 0.012), gain, [[pitch, 0.012, 1], [pitch * 0.41, 0.03, 0.5]], true)
  }
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'low', 300, { loop: true }), 0.05)
  return finishLoop(out, rate, 0.6)
}

export const panes: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 14
  const gust = drift(rng, seconds, 4)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 330 + gust(t) * 120, { q: 3, loop: true })
  hum(out, rate, cyclic(41, seconds), [0.1, 0.05])
  for (let tick = 0; tick < 9; tick++) strike(out, rate, rng() * seconds, between(rng, 0.2, 0.7), [[3300 + rng() * 900, 0.05, 1], [5400, 0.03, 0.5], [780, 0.09, 0.35]], true)
  return finishLoop(out, rate, 0.7)
}

export const pages: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 15
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', 210, { loop: true })
  const paper = filter(whiteNoise(rate, seconds, rng), rate, 'high', 2600, { loop: true })
  for (let i = 0; i < paper.length; i++) {
    const turn = (i / rate) % 5
    paper[i] *= turn < 0.55 ? Math.sin((turn / 0.55) * Math.PI) ** 2 * (0.6 + 0.4 * Math.sin(turn * 70)) : 0
  }
  mix(out, paper, 0.55)
  return finishLoop(out, rate, 0.5)
}

export const ballast: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 10
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', 120, { loop: true })
  hum(out, rate, cyclic(100, seconds), [0.16, 0.1, 0.02, 0.05], 1, 0.25)
  hum(out, rate, cyclic(100.7, seconds), [0.12, 0.07, 0.04], 1, 0.25)
  return finishLoop(out, rate, 0.6)
}

export const pipes: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 13
  const flow = drift(rng, seconds, 3)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 150 + flow(t) * 70, { loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 900 + flow(t) * 260, { q: 2, loop: true }), 0.12)
  for (const start of [1.2, 4.9, 5.4, 9.7]) strike(out, rate, start, between(rng, 0.3, 0.6), [[1180, 0.05, 1], [1910, 0.03, 0.5], [420, 0.12, 0.4]], true)
  return finishLoop(out, rate, 0.7)
}

export const hvac: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 8
  const surge = drift(rng, seconds, 1)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 150 + surge(t) * 45, { loop: true })
  filter(out, rate, 'low', 260, { loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', 430, { q: 1.3, loop: true }), 0.06)
  const duct = tape(rate, seconds)
  for (const [frequency, gain] of [[48.5, 0.05], [49.25, 0.04], [97.5, 0.028], [146.25, 0.012]]) hum(duct, rate, cyclic(frequency, seconds), [1, 0.2], gain)
  mix(out, duct)
  shape(out, rate, (t) => 1 + surge(t) * 0.25)
  return finishLoop(out, rate, 0.75)
}

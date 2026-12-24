import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { cyclic, drift, echo, filter, finish, finishLoop, hum, mix, type Mode, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import { corridor, friction, hall, sheetMetal } from '../engine/materials.ts'
import { pause, speak } from './voice.ts'

const SAW_HERTZ = 178
const SAW_PARTIALS = [0.5, 0.42, 0.3, 0.34, 0.2, 0.22, 0.12, 0.14, 0.08, 0.09]

const steel = (rng: Rng): Mode[] => [1, 1.62, 2.76, 3.9].map((ratio, index) => [between(rng, 1750, 2500) * ratio, 0.16 / (1 + index * 0.6), 1 / (1 + index * 0.4)])

export const instruments: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.7)
  const tray = sheetMetal(rng, between(rng, 480, 640)).slice(0, 6)
  let time = 0.004
  for (let touch = 0; touch < 3 + Math.floor(rng() * 4); touch++) {
    const force = between(rng, 0.35, 1)
    strike(out, rate, time, force, steel(rng))
    strike(out, rate, time + 0.002, force * 0.35, tray)
    time += between(rng, 0.05, 0.3)
  }
  const seconds = between(rng, 0.25, 0.45)
  const slide = friction(rate, rng, seconds, 300, 900, [[3100, 14, 1], [3380, 18, 0.7]])
  mix(out, shape(slide, rate, (t) => swell(t, 0, seconds * 0.8, seconds)), 0.8, Math.round(time * 0.7 * rate))
  return finish(echo(out, rate, hall), rate, 0.75)
}

export const sawStart: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 2.3
  const out = tape(rate, seconds)
  strike(out, rate, 0.003, 1, [[1300, 0.01, 1], [420, 0.02, 0.8]])
  hum(out, rate, (t) => 26 + (SAW_HERTZ - 26) * (1 - Math.exp(-2.4 * t)) + between(rng, -1.5, 1.5), SAW_PARTIALS, 0.8)
  const teeth = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 500 + 2600 * ramp(t, 0, 1.4), { q: 1.8 })
  mix(out, shape(teeth, rate, (t) => ramp(t, 0.1, 1.5)), 1.1)
  shape(out, rate, (t) => (0.3 + 0.7 * ramp(t, 0, 1)) * (1 - ramp(t, seconds - 0.35, seconds - 0.02)))
  return finish(saturate(out, 2), rate, 0.9)
}

export const saw: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 2
  const motor = cyclic(SAW_HERTZ, seconds)
  const load = drift(rng, seconds, 7)
  const out = hum(tape(rate, seconds), rate, motor, SAW_PARTIALS, 0.8)
  hum(out, rate, cyclic(SAW_HERTZ * 1.03, seconds), [0.2, 0, 0.16, 0, 0.1])
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 3100 + load(t) * 500, { q: 1.6, loop: true }), 0.9)
  shape(out, rate, (t) => 0.8 + load(t) * 0.25)
  return finishLoop(saturate(out, 2), rate, 0.8)
}

export const maskBreath: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 5.4)
  for (let cycle = 0; cycle < 3; cycle++) {
    const start = cycle * 1.8 + between(rng, 0, 0.08)
    const inward = between(rng, 0.55, 0.68)
    const outward = between(rng, 0.75, 0.9)
    const inhale = speak(rate, rng, [{ ...pause(inward), breath: 1.2, formants: [430, 980, 1900] }], { pitch: () => 110, voicing: 0, air: 1.4, rough: 0.6, size: 0.86, slur: 0.05 })
    const exhale = speak(rate, rng, [{ ...pause(outward), breath: 1, voice: 0.16, formants: [380, 760, 1700] }], { pitch: (t) => 92 - 18 * t, voicing: 1, air: 1.2, rough: 0.9, size: 0.8, slur: 0.05 })
    mix(out, shape(inhale, rate, (t) => swell(t, 0, inward * 0.8, inward + 0.05) * (1 + 0.45 * Math.sin(t * 150))), 0.9, Math.round(start * rate))
    mix(out, shape(exhale, rate, (t) => swell(t, 0, outward * 0.2, outward + 0.05)), 1.1, Math.round((start + inward + 0.1) * rate))
    puff(out, rate, rng, start + inward + 0.05, 0.03, 0.5, 1500, 1.4)
  }
  return finishLoop(filter(out, rate, 'low', 1250, { q: 1.3, loop: true }), rate, 0.8)
}

export const hardStep: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.34)
  const heel = between(rng, 190, 240)
  strike(out, rate, 0.002, 1, [[heel, 0.03, 1], [heel * 2.7, 0.014, 0.9], [heel * 7.2, 0.007, 0.7]])
  puff(out, rate, rng, 0.002, 0.01, 2.4, between(rng, 3000, 4200), 0.9)
  strike(out, rate, between(rng, 0.04, 0.055), 0.45, [[heel * 1.6, 0.016, 1], [heel * 5, 0.006, 0.6]])
  return finish(echo(out, rate, corridor), rate, 0.9)
}

export const ratchet: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.5)
  const clicks = 6 + Math.floor(rng() * 4)
  for (let click = 0; click < clicks; click++) strike(out, rate, 0.004 + (click / clicks) ** 1.25 * 1.05, 0.5 + click / clicks / 2, [[2400 + click * 60, 0.01, 1], [870, 0.018, 0.8], [310, 0.02, 0.5]])
  strike(out, rate, 1.12, 1, [[540, 0.05, 1], [1480, 0.03, 0.8]])
  return finish(echo(out, rate, corridor), rate, 0.8)
}

export const springSnap: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.3)
  strike(out, rate, 0.003, 1.4, sheetMetal(rng, 260))
  strike(out, rate, 0.003, 1.4, [[74, 0.09, 1], [165, 0.05, 0.8]])
  puff(out, rate, rng, 0.003, 0.03, 2, 2400, 0.7)
  hum(out, rate, (t) => 88 - 24 * t, [0.2, 0.3, 0.2, 0.25, 0.12].map((partial) => partial * 0.5))
  shape(out, rate, (t) => Math.exp(-4.5 * t))
  return finish(echo(saturate(out, 2), rate, hall), rate, 0.95)
}

export const wireTwang: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.6
  const out = tape(rate, seconds)
  const tension = between(rng, 150, 190)
  hum(out, rate, (t) => tension * (1 + 0.16 * Math.exp(-9 * t) + 0.012 * Math.sin(t * 38)), [0.5, 0.45, 0.4, 0.3, 0.28, 0.2, 0.16, 0.12])
  hum(out, rate, tension * 7.13, [0.16, 0.1])
  shape(out, rate, (t) => ramp(t, 0, 0.003) * Math.exp(-3.6 * t))
  puff(out, rate, rng, 0.001, 0.015, 1.2, 3600, 1)
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const gasHiss: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.2
  const pressure = filter(whiteNoise(rate, seconds, rng), rate, 'high', (t) => 1500 + 900 * Math.exp(-3 * t))
  mix(pressure, filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 2900 - 700 * ramp(t, 0, seconds), { q: 7 }), 1.6)
  shape(pressure, rate, (t) => ramp(t, 0, 0.02) * (0.25 + 0.75 * Math.exp(-1.6 * t)) * (1 - ramp(t, seconds - 0.9, seconds - 0.02)))
  const out = tape(rate, seconds + 0.25)
  mix(out, pressure)
  strike(out, rate, 0.002, 1.2, [[620, 0.03, 1], [1900, 0.015, 0.8]])
  return finish(out, rate, 0.8)
}

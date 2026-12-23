import { between, createRng, type Rng } from '../../shared/rng.ts'
import { echo, filter, finish, mix, type Mode, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from './dsp.ts'

const hall = [[0.023, 0.22], [0.047, 0.18], [0.079, 0.14], [0.131, 0.1], [0.193, 0.07]] as const

function friction(rate: number, rng: Rng, seconds: number, slow: number, fast: number, resonances: readonly Mode[]) {
  const pulses = tape(rate, seconds)
  const speed = wander(rng, seconds, 5)
  const grip = wander(rng, seconds, 13)
  let phase = 0
  for (let i = 0; i < pulses.length; i++) {
    const t = i / rate
    phase += (slow + (fast - slow) * (speed(t) * 0.5 + 0.5) ** 2) / rate
    if (phase < 1) continue
    phase -= 1 + (rng() - 0.5) * 0.24
    pulses[i] = Math.max(0, 0.35 + grip(t)) * between(rng, 0.55, 1)
  }
  const out = tape(rate, seconds)
  for (const [frequency, q, gain] of resonances) mix(out, filter(pulses.slice(), rate, 'band', (t) => frequency * (1 + speed(t) * 0.05), { q }), gain)
  return out
}

function tail(out: Float32Array, rate: number, rng: Rng, time: number, seconds: number, gain: number, cutoff: number) {
  const air = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0, 0.03) * Math.exp((-6 * t) / seconds))
  return mix(out, filter(filter(air, rate, 'low', cutoff), rate, 'high', 70), gain, Math.round(time * rate))
}

const sheetMetal = (rng: Rng, base: number): Mode[] =>
  [1, 1.47, 2.09, 2.56, 3.39, 4.08, 5.23, 6.71, 8.4, 11.3].map((ratio, index) => [base * ratio * between(rng, 0.97, 1.03), 0.3 / (1 + index * 0.35), 1 / (1 + index * 0.22)])

export const doorCreak: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 2, 2.9)
  const out = tape(rate, seconds + 0.4)
  const wood = friction(rate, rng, seconds, 24, between(rng, 120, 210), [[390, 7, 1], [760, 9, 0.9], [1310, 11, 0.8], [2240, 12, 0.6], [3350, 10, 0.35]])
  mix(out, shape(wood, rate, (t) => swell(t, 0, seconds * 0.35, seconds) ** 0.6), 3)
  strike(out, rate, seconds - 0.05, 0.12, [[140, 0.05, 1], [420, 0.03, 0.5]])
  return finish(echo(saturate(out, 1.4), rate, hall), rate, 0.75)
}

export const doorSlam: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.2)
  puff(out, rate, rng, 0.002, 0.03, 0.5, 700)
  const hit = 0.035
  strike(out, rate, hit, 1.6, [[44, 0.16, 1], [69, 0.13, 0.9], [113, 0.08, 0.7], [187, 0.05, 0.6], [342, 0.03, 0.4]])
  puff(out, rate, rng, hit, 0.12, 3, 480, 0.6)
  puff(out, rate, rng, hit, 0.02, 1.6, 2300, 0.7)
  let time = hit + 0.05
  for (let rattle = 0; rattle < 5; rattle++) {
    strike(out, rate, time, 0.3 / (rattle + 1), [[1240, 0.02, 1], [2870, 0.012, 0.8], [410, 0.03, 1]])
    time += between(rng, 0.03, 0.075)
  }
  tail(out, rate, rng, hit, 1.9, 1.1, 620)
  return finish(saturate(echo(out, rate, hall), 1.9), rate, 0.97)
}

export const doorLocked: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1)
  const latch: Mode[] = [[930, 0.018, 1], [1870, 0.014, 0.8], [3420, 0.01, 0.6]]
  const panel: Mode[] = [[86, 0.06, 1], [163, 0.045, 0.9], [297, 0.025, 0.6]]
  strike(out, rate, 0.004, 0.6, latch)
  puff(out, rate, rng, 0.004, 0.02, 0.6, 2600)
  mix(out, friction(rate, rng, 0.09, 300, 520, [[2700, 14, 1], [4100, 12, 0.5]]), 0.6, Math.round(rate * 0.02))
  for (const start of [0.12, between(rng, 0.29, 0.34), between(rng, 0.44, 0.5)]) {
    strike(out, rate, start, between(rng, 0.7, 1), panel)
    strike(out, rate, start + 0.006, between(rng, 0.4, 0.7), latch)
    puff(out, rate, rng, start, 0.03, 0.9, 650)
    strike(out, rate, start + 0.035, 0.25, latch)
  }
  strike(out, rate, 0.66, 0.5, latch)
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const lockerOpen: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.5)
  const sheet = sheetMetal(rng, 168)
  strike(out, rate, 0.004, 0.5, [[1450, 0.02, 1], [2950, 0.016, 0.8], [5100, 0.008, 0.5]])
  strike(out, rate, 0.05, 0.35, sheet)
  const hinge = friction(rate, rng, 0.75, 70, 330, [[880, 13, 1], [1720, 16, 0.9], [2930, 14, 0.6]])
  mix(out, shape(hinge, rate, (t) => swell(t, 0, 0.3, 0.75)), 1.8, Math.round(rate * 0.09))
  for (let tremble = 0; tremble < 6; tremble++) strike(out, rate, between(rng, 0.1, 0.8), between(rng, 0.03, 0.1), sheet)
  return finish(echo(out, rate, hall), rate, 0.8)
}

export const lockerClose: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.6)
  const sheet = sheetMetal(rng, 152)
  strike(out, rate, 0.004, 1, sheet)
  strike(out, rate, 0.004, 1, [[74, 0.07, 1], [121, 0.05, 0.8]])
  puff(out, rate, rng, 0.004, 0.05, 1.6, 1100, 0.6)
  strike(out, rate, 0.055, 0.45, sheet)
  strike(out, rate, 0.12, 0.4, [[1390, 0.02, 1], [3100, 0.014, 0.8]])
  strike(out, rate, 0.17, 0.14, sheet)
  return finish(saturate(echo(out, rate, hall), 1.4), rate, 0.9)
}

export const liftDoors: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 3)
  strike(out, rate, 0.01, 0.6, [[92, 0.06, 1], [410, 0.03, 0.6], [1230, 0.02, 0.4]])
  const slide = shape(whiteNoise(rate, 2.1, rng), rate, (t) => swell(t, 0, 0.5, 2.1) ** 0.5)
  mix(out, filter(slide.slice(), rate, 'band', (t) => 300 + swell(t, 0, 1, 2.1) * 420, { q: 1.5 }), 0.7, Math.round(rate * 0.08))
  mix(out, filter(slide, rate, 'band', 3700, { q: 3 }), 0.12, Math.round(rate * 0.08))
  const scrape = friction(rate, rng, 1.9, 30, 90, [[640, 9, 1], [1500, 11, 0.6]])
  mix(out, shape(scrape, rate, (t) => swell(t, 0, 0.9, 1.9)), 0.9, Math.round(rate * 0.15))
  strike(out, rate, 2.14, 1, [[63, 0.1, 1], [128, 0.06, 0.8], [530, 0.04, 0.4], [1720, 0.02, 0.3]])
  puff(out, rate, rng, 2.14, 0.05, 1.2, 600)
  return finish(echo(out, rate, hall), rate, 0.8)
}

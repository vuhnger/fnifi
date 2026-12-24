import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, ramp, type Recipe, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { room, sheetMetal } from '../engine/materials.ts'

export const tapRun: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.6
  const out = tape(rate, seconds + 0.4)
  const pressure = wander(rng, seconds, 7)
  const flow = (t: number) => ramp(t, 0.05, 0.4) * (1 - ramp(t, seconds - 0.5, seconds)) * (0.75 + pressure(t) * 0.2)
  const jet = shape(whiteNoise(rate, seconds, rng), rate, flow)
  mix(out, filter(jet.slice(), rate, 'band', 1900, { q: 0.6 }), 0.7)
  mix(out, filter(jet, rate, 'band', 430, { q: 1.4 }), 0.5)
  for (let drop = 0; drop < 62; drop++) {
    const time = 0.3 + rng() * (seconds - 0.7)
    const size = rng()
    strike(out, rate, time, between(rng, 0.05, 0.16), [[2100 - size * 1500, 0.01 + size * 0.02, 1]])
  }
  strike(out, rate, 0.03, 0.5, sheetMetal(rng, 900).slice(0, 4))
  strike(out, rate, seconds - 0.05, 0.4, sheetMetal(rng, 820).slice(0, 4))
  return finish(echo(out, rate, room), rate, 0.6)
}

export const flush: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4.6
  const out = tape(rate, seconds)
  strike(out, rate, 0.01, 0.8, [[260, 0.03, 1], [720, 0.02, 0.6]])
  const rush = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0.06, 0.5) * Math.exp(-Math.max(0, t - 1.2) * 1.9))
  mix(out, filter(rush, rate, 'low', (t) => 500 + 1500 * swell(t, 0, 0.9, 3)), 1.1)
  const throat = wander(rng, seconds, 9)
  const drain = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 1.4, 2.1, 3.2) * (0.4 + Math.max(0, throat(t))))
  mix(out, filter(drain, rate, 'band', (t) => 240 + throat(t) * 120, { q: 5 }), 2.2)
  const refill = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 2, 2.9, seconds) * 0.4)
  mix(out, filter(refill, rate, 'band', 3100, { q: 1.6 }), 0.4)
  return finish(echo(out, rate, room), rate, 0.75)
}

export const rummage: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.7
  const out = tape(rate, seconds)
  for (let grab = 0; grab < 6; grab++) {
    const start = grab * 0.22 + rng() * 0.08
    const length = between(rng, 0.12, 0.3)
    const paper = shape(whiteNoise(rate, length, rng), rate, (t) => swell(t, 0, length * 0.3, length) * (0.4 + rng() * 0.6))
    mix(out, filter(paper, rate, 'band', between(rng, 1700, 4200), { q: 0.9 }), 0.8, Math.round(start * rate))
    if (rng() < 0.6) strike(out, rate, start + length * 0.5, between(rng, 0.1, 0.3), sheetMetal(rng, between(rng, 500, 900)).slice(0, 4))
  }
  return finish(echo(out, rate, room), rate, 0.7)
}

export const knock: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.9)
  const panel = between(rng, 145, 190)
  let time = 0.01
  for (let hit = 0; hit < 3; hit++) {
    const force = between(rng, 0.7, 1)
    strike(out, rate, time, force, [[panel, 0.06, 1], [panel * 2.3, 0.035, 0.7], [panel * 4.9, 0.018, 0.5]])
    puff(out, rate, rng, time, 0.015, force, 1100)
    time += between(rng, 0.26, 0.42)
  }
  return finish(echo(out, rate, room), rate, 0.85)
}

export const bookDrop: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.2)
  const slide = shape(whiteNoise(rate, 0.22, rng), rate, (t) => swell(t, 0, 0.16, 0.22))
  mix(out, filter(slide, rate, 'band', 1400, { q: 0.8 }), 0.25)
  strike(out, rate, 0.48, 1.2, [[74, 0.07, 1], [152, 0.045, 0.8], [390, 0.02, 0.5]])
  puff(out, rate, rng, 0.48, 0.09, 2.2, 1000, 0.6)
  puff(out, rate, rng, 0.56, 0.16, 0.8, 2900, 0.7)
  return finish(echo(out, rate, room), rate, 0.85)
}

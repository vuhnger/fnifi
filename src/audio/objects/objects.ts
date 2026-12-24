import { between, createRng, pick } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, type Mode, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { friction, glassModes, hall, sheetMetal } from '../engine/materials.ts'

export const clatter: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.6)
  const material = pick(rng, [
    () => sheetMetal(rng, between(rng, 330, 620)),
    () => glassModes(rng, between(rng, 700, 1100), 0.09),
    (): Mode[] => [[between(rng, 170, 260), 0.05, 1], [between(rng, 420, 640), 0.03, 0.8], [between(rng, 1100, 1500), 0.014, 0.5]],
  ])
  const pieces = Array.from({ length: 2 + Math.floor(rng() * 3) }, () => ({ modes: material(), start: 0.004 + rng() ** 2 * 0.7, force: between(rng, 0.5, 1), gap: between(rng, 0.18, 0.34) }))
  for (const { modes, start, force, gap } of pieces) {
    let time = start
    let height = 1
    while (height > 0.04 && time < 2) {
      strike(out, rate, time, force * height, modes)
      strike(out, rate, time, force * height * 0.8, [[between(rng, 80, 120), 0.04, 1]])
      puff(out, rate, rng, time, 0.012, force * height, between(rng, 1200, 2600), 0.8)
      time += Math.max(0.018, gap * height) * between(rng, 0.8, 1.2)
      height *= between(rng, 0.45, 0.72)
    }
  }
  return finish(echo(out, rate, hall), rate, 0.9)
}

export const chairScrape: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.7, 1.5)
  const out = tape(rate, seconds + 0.6)
  const leg = between(rng, 0.85, 1.2)
  const scrape = friction(rate, rng, seconds, 55, between(rng, 150, 260), [[310 * leg, 5, 1], [690 * leg, 8, 1], [1180 * leg, 10, 0.7], [2050 * leg, 9, 0.5]])
  mix(out, shape(scrape, rate, (t) => swell(t, 0, seconds * 0.2, seconds) ** 0.5), 3)
  const floor = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0, seconds * 0.3, seconds))
  mix(out, filter(floor, rate, 'band', 900, { q: 0.7 }), 0.3)
  if (rng() < 0.6) strike(out, rate, seconds - 0.02, 0.8, [[130, 0.05, 1], [340, 0.03, 0.7], [910, 0.015, 0.4]])
  return finish(echo(saturate(out, 1.5), rate, hall), rate, 0.85)
}

export const drag: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const pulls = 2 + Math.floor(rng() * 2)
  const out = tape(rate, pulls * 1.25 + 0.6)
  for (let pull = 0; pull < pulls; pull++) {
    const start = pull * 1.25 + between(rng, 0, 0.18)
    const seconds = between(rng, 0.7, 1)
    const weight = wander(rng, seconds, 26)
    const cloth = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0, seconds * 0.4, seconds) * (0.7 + weight(t) * 0.5))
    mix(out, filter(cloth.slice(), rate, 'low', 260), 2.4, Math.round(start * rate))
    mix(out, filter(cloth, rate, 'band', (t) => 700 + 260 * ramp(t, 0, seconds), { q: 1.1 }), 0.55, Math.round(start * rate))
    strike(out, rate, start + seconds, between(rng, 0.4, 0.8), [[58, 0.11, 1], [97, 0.07, 0.7], [205, 0.03, 0.3]])
  }
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const crawl: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.95)
  const panel = sheetMetal(rng, between(rng, 95, 150))
  strike(out, rate, 0.003, 0.9, panel)
  strike(out, rate, 0.003, 1.1, [[62, 0.08, 1], [104, 0.05, 0.6]])
  puff(out, rate, rng, 0.003, 0.05, 1.4, 640, 0.8)
  const seconds = between(rng, 0.2, 0.34)
  const nails = friction(rate, rng, seconds, 70, between(rng, 240, 420), [[1900, 8, 1], [3100, 11, 0.8], [4700, 9, 0.4]])
  mix(out, shape(nails, rate, (t) => swell(t, 0, seconds * 0.3, seconds)), 0.9, Math.round(between(rng, 0.09, 0.16) * rate))
  strike(out, rate, between(rng, 0.3, 0.42), 0.35, panel)
  return finish(echo(saturate(out, 1.4), rate, hall), rate, 0.9)
}

export const scuttle: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.9, 1.5)
  const out = tape(rate, seconds + 0.5)
  const panel = sheetMetal(rng, between(rng, 210, 300)).slice(0, 5)
  let time = 0.01
  while (time < seconds) {
    const force = between(rng, 0.25, 0.8) * (0.4 + 0.6 * swell(time, -0.1, seconds * 0.5, seconds + 0.2))
    strike(out, rate, time, force * 0.5, panel)
    strike(out, rate, time, force, [[between(rng, 1500, 2300), 0.007, 1], [between(rng, 3200, 5200), 0.004, 0.8]])
    time += between(rng, 0.035, 0.085) * (rng() < 0.12 ? 3 : 1)
  }
  return finish(echo(out, rate, hall), rate, 0.8)
}

import { between, createRng } from '../../shared/rng.ts'
import { bow, type Curve, cyclic, drift, echo, filter, finish, finishLoop, hum, level, mix, type Mode, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from './dsp.ts'
import { TAU } from '../../shared/math.ts'

const semitones = (steps: number) => 2 ** (steps / 12)
const nave = [[0.071, 0.3], [0.127, 0.26], [0.211, 0.2], [0.317, 0.15], [0.461, 0.1]] as const

const body = (samples: Float32Array, rate: number, loop = false) => {
  const warm = filter(samples.slice(), rate, 'band', 1150, { q: 0.8, loop })
  mix(warm, filter(samples.slice(), rate, 'band', 2900, { q: 1.4, loop }), 0.8)
  return mix(warm, filter(samples, rate, 'high', 4200, { loop }), 0.25)
}

function subDrop(rate: number, seconds: number, from: number, to: number, speed: number) {
  const drop = hum(tape(rate, seconds), rate, (t) => to + (from - to) * Math.exp(-t * speed), [1, 0.35, 0.12])
  return shape(drop, rate, (t) => Math.min(1, t / 0.004) * (1 - ramp(t, seconds * 0.25, seconds)) ** 1.6)
}

export const stingerCluster: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.6
  const strings = tape(rate, seconds)
  for (let player = 0; player < 13; player++) {
    const root = 622 * semitones(player * 1.06 + between(rng, -0.25, 0.25))
    const shake = wander(rng, seconds, 11)
    const slide = between(rng, -2.2, 0.8)
    bow(strings, rate, (t) => root * semitones(Math.exp(-t * 26) * -5 + slide * ramp(t, 1, seconds) + shake(t) * 0.35), 0.1, rng())
  }
  const tremble = wander(rng, seconds, 27)
  const out = body(strings, rate)
  shape(out, rate, (t) => Math.min(1, t / 0.006) * (0.45 + 0.55 * Math.exp(-t * 3.2)) * (1 - ramp(t, 1.4, seconds)) * (0.85 + tremble(t) * 0.3))
  level(out, 1)
  mix(out, subDrop(rate, 2.2, 118, 31, 5), 0.42)
  puff(out, rate, rng, 0.001, 0.22, 1.5, 1900, 0.4)
  strike(out, rate, 0.001, 0.4, [[58, 0.2, 1], [143, 0.12, 0.6], [391, 0.07, 0.4]])
  return finish(saturate(out, 1.9), rate, 0.98)
}

export const stingerDrop: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 5
  const out = subDrop(rate, seconds, 96, 27, 1.5)
  const brass = tape(rate, seconds)
  for (const step of [0, 1, 6, 7.1, 13]) bow(brass, rate, (t) => 55 * semitones(step - 1.6 * ramp(t, 0.3, seconds)), 0.17, rng())
  filter(brass, rate, 'low', (t) => 90 + 1500 * Math.exp(-t * 2.4), { q: 1.4 })
  mix(out, shape(brass, rate, (t) => Math.min(1, t / 0.03) * (1 - ramp(t, 0.6, seconds)) ** 2), 1)
  strike(out, rate, 0.002, 1.2, [[36, 0.5, 1], [53, 0.4, 0.8], [89, 0.2, 0.6], [171, 0.1, 0.3]])
  puff(out, rate, rng, 0.002, 0.5, 1.4, 260, 0.5)
  const breath = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0.1, 1.1, 4.4) ** 2)
  mix(out, filter(breath, rate, 'band', (t) => 380 + 260 * Math.sin(t * 1.3), { q: 5 }), 0.4)
  return finish(saturate(out, 2.1), rate, 0.95)
}

export const stingerScrape: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3
  const strings = tape(rate, seconds)
  for (let player = 0; player < 7; player++) {
    const root = between(rng, 480, 700)
    const jag = wander(rng, seconds, 19)
    const delay = rng() * 0.25
    bow(strings, rate, (t) => root * semitones(27 * ramp(t, delay, 1.6 + delay) ** 1.7 + jag(t) * 0.8), 0.16, rng())
  }
  const grind = wander(rng, seconds, 75)
  const out = shape(body(strings, rate), rate, (t) => ramp(t, 0, 0.25) * (1 - ramp(t, 1.75, 2.2)) * (0.62 + grind(t) * 0.5))
  for (let hit = 0; hit < 11; hit++) {
    const time = between(rng, 0.02, 1.7)
    strike(out, rate, time, between(rng, 0.1, 0.35), [[between(rng, 300, 900), 0.03, 1], [between(rng, 1300, 2600), 0.016, 0.8]])
    puff(out, rate, rng, time, 0.03, 0.5, 2600, 0.8)
  }
  mix(level(out, 1), subDrop(rate, 1.1, 84, 30, 4), 0.55, Math.round(rate * 1.8))
  return finish(saturate(echo(out, rate, nave), 2.2), rate, 0.95)
}

export const SECOND_THUMP = 0.215

export const heartbeat: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.75)
  const thump = (time: number, frequency: number, gain: number) => {
    const beat = hum(tape(rate, 0.4), rate, (t) => frequency * (1 + 1.6 * Math.exp(-t * 45)), [1, 0.6, 0.35, 0.2])
    mix(out, shape(beat, rate, (t) => Math.min(1, t / 0.005) * Math.exp(-t * 13)), gain, Math.round(time * rate))
    puff(out, rate, rng, time, 0.06, gain, 130)
    puff(out, rate, rng, time + 0.02, 0.05, gain * 0.35, 900, 2)
  }
  thump(0.004, 43, 1)
  thump(SECOND_THUMP, 55, 0.8)
  return finish(filter(saturate(out, 4.5), rate, 'low', 900), rate, 0.95)
}

export const blood: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 5
  const surge = drift(rng, seconds, 7)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 420, { q: 1.1, loop: true })
  shape(out, rate, (t) => 0.7 + surge(t) * 0.5)
  for (const [pitch, gain] of [[5210, 0.05], [5216, 0.05], [6140, 0.03]]) hum(out, rate, cyclic(pitch, seconds), [gain])
  return finishLoop(out, rate, 0.7)
}

export const bell: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 7.5)
  const prime = between(rng, 196, 208)
  const partials = [[0.5, 2.2, 0.8], [1, 1.5, 0.8], [1.19, 1.25, 1], [1.5, 0.8, 0.45], [2, 0.95, 0.8], [2.52, 0.5, 0.35], [3.01, 0.4, 0.3], [4.17, 0.25, 0.2]] as const
  const modes = partials.flatMap(([ratio, decay, gain]): Mode[] => [[prime * ratio, decay, gain], [prime * ratio + between(rng, 0.4, 1.3), decay * 0.9, gain * 0.8]])
  strike(out, rate, 0.01, 0.5, modes)
  puff(out, rate, rng, 0.01, 0.03, 0.5, 900)
  shape(out, rate, (t) => 1 - ramp(t, 5, 7.4))
  return finish(filter(echo(out, rate, nave), rate, 'low', 1250), rate, 0.75)
}

export const wind: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 11
  const gust = drift(rng, seconds, 1)
  const turn = drift(rng, seconds, 3)
  const force = (t: number) => Math.max(0.12, 0.5 + gust(t) * 0.6)
  const air = whiteNoise(rate, seconds, rng)
  const howl: Curve = (t) => 340 + 230 * gust(t) + 40 * turn(t)
  const out = shape(filter(air.slice(), rate, 'band', howl, { q: 11, loop: true }), rate, (t) => 1.7 * force(t) ** 1.6)
  mix(out, shape(filter(air.slice(), rate, 'band', (t) => howl(t) * 1.83 + 60, { q: 15, loop: true }), rate, (t) => 1.1 * force(t) ** 2.4))
  mix(out, shape(filter(air.slice(), rate, 'low', 190, { loop: true }), rate, (t) => 0.9 * force(t) * (1 + turn(t) * 0.5)))
  mix(out, shape(filter(air, rate, 'high', 2800, { loop: true }), rate, (t) => 0.035 * force(t) ** 2))
  for (let tick = 0; tick < 5; tick++) strike(out, rate, rng() * seconds, between(rng, 0.03, 0.09), [[between(rng, 480, 720), 0.02, 1], [between(rng, 1500, 2300), 0.012, 0.6]], true)
  return finishLoop(out, rate, 0.8)
}

export const dread: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 16
  const out = tape(rate, seconds)
  for (const [frequency, gain, turns] of [[36.7, 0.5, 1], [38.9, 0.42, 2], [55.1, 0.3, 1], [58.3, 0.24, 3], [77.9, 0.16, 2]]) {
    const phase = rng() * TAU
    const voice = hum(tape(rate, seconds), rate, cyclic(frequency, seconds), [1, 0.5, 0.36, 0.2, 0.14], 1, rng() * TAU)
    mix(out, shape(voice, rate, (t) => 0.55 + 0.45 * Math.sin((TAU * turns * t) / seconds + phase)), gain)
  }
  saturate(out, 1.4)
  const lean = drift(rng, seconds, 1)
  const moan = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 210 + 60 * lean(t), { q: 14, loop: true })
  mix(out, shape(moan, rate, (t) => 0.55 + 0.5 * lean(t)), 0.9)
  const glass = tape(rate, seconds)
  for (const frequency of [1245, 1319, 1865]) hum(glass, rate, cyclic(frequency, seconds), [1, 0, 0.12], 0.014, rng() * TAU)
  const shine = drift(rng, seconds, 2)
  mix(out, shape(glass, rate, (t) => Math.max(0, shine(t)) ** 1.5))
  return finishLoop(out, rate, 0.8)
}

export const chase: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const beat = 0.38
  const beats = 12
  const seconds = beat * beats
  const strings = tape(rate, seconds)
  for (let player = 0; player < 9; player++) {
    const root = cyclic(740 * semitones(player * 1.08), seconds)
    const slide = drift(rng, seconds, 1)
    const shake = drift(rng, seconds, 21)
    bow(strings, rate, (t) => root * (1 + slide(t) * 0.05 + shake(t) * 0.012), 0.1, rng())
  }
  const shriek = shape(body(strings, rate, true), rate, (t) => {
    const stroke = (t / (beat / 2)) % 1
    const swellUp = 0.35 + 0.65 * ((t / (beat * 4)) % 1)
    return swellUp * Math.min(1, stroke / 0.06, (1 - stroke) / 0.12) * (0.45 + 0.55 * (1 - stroke))
  })
  const drums = tape(rate, seconds)
  for (let half = 0; half < beats * 2; half++) {
    const force = [1, 0, 0.45, 0.6, 0.9, 0, 0.3, 0.75][half % 8]
    if (force === 0) continue
    const time = half * (beat / 2)
    strike(drums, rate, time, force * 1.5, [[43, 0.13, 1], [66, 0.09, 0.8], [104, 0.05, 0.5], [187, 0.025, 0.3]], true)
    puff(drums, rate, rng, time, 0.05, force * 0.9, 340, 0.7, true)
    if (half % 8 === 3) strike(drums, rate, time, 0.16, [[530, 0.06, 1], [871, 0.05, 0.8], [1490, 0.03, 0.6], [2670, 0.02, 0.4]], true)
  }
  const pulse = hum(tape(rate, seconds), rate, cyclic(41.2, seconds), [1, 0.5, 0.3])
  const out = mix(drums, shape(pulse, rate, (t) => 1 - ((t / beat) % 1) * 0.8), 0.35)
  mix(level(out, 1), level(shriek, 1), 0.75)
  return finishLoop(saturate(out, 1.8), rate, 0.9)
}

export const impulse: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.9
  const out = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0.004, 0.02) * Math.exp(-t * 4.4) * 0.35)
  filter(out, rate, 'low', (t) => 700 + 5200 * Math.exp(-t * 4))
  for (let bounce = 0; bounce < 16; bounce++) {
    const index = Math.round((0.006 + rng() ** 1.5 * 0.085) * rate)
    out[index] += between(rng, 0.25, 0.75) * (rng() < 0.5 ? -1 : 1) * Math.exp((-index / rate) * 12)
  }
  return finish(out, rate, 0.8)
}

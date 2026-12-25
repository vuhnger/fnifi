import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, finish, level, mix, puff, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise, filter } from '../engine/dsp.ts'
import { corridor, friction } from '../engine/materials.ts'
import { babble, pause, type Phone, speak, vowel } from './voice.ts'

export const skitter: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.45, 0.6)
  const out = tape(rate, seconds + 0.25)
  let time = 0.004
  while (time < seconds) {
    const force = between(rng, 0.45, 1)
    const palm = between(rng, 210, 330)
    strike(out, rate, time, force, [[palm, 0.018, 1], [palm * 2.7, 0.009, 0.7], [between(rng, 90, 125), 0.03, 0.8]])
    puff(out, rate, rng, time, 0.016, force * 1.3, between(rng, 900, 1500), 0.8)
    for (let nail = 0; nail < 3; nail++) strike(out, rate, time + between(rng, 0.004, 0.022), force * 0.5, [[between(rng, 2600, 4300), 0.004, 1]])
    time += between(rng, 0.03, 0.075)
  }
  return finish(echo(saturate(out, 1.5), rate, corridor), rate, 0.9)
}

export const jointCrack: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.35, 0.5)
  const out = tape(rate, seconds + 0.25)
  const cracks = 3 + Math.floor(rng() * 4)
  for (let crack = 0; crack < cracks; crack++) {
    const time = 0.01 + (crack / cracks) ** 1.4 * seconds
    const force = between(rng, 0.4, 1)
    strike(out, rate, time, force, [[between(rng, 480, 760), 0.011, 1], [between(rng, 1250, 1900), 0.006, 0.9], [between(rng, 150, 210), 0.02, 0.6]])
    puff(out, rate, rng, time, 0.007, force, 3100, 0.9)
  }
  const strain = wander(rng, seconds, 40)
  const tendon = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0, seconds * 0.6, seconds) * Math.max(0, strain(t)))
  mix(out, filter(tendon, rate, 'band', 820, { q: 5 }), 0.9)
  return finish(echo(out, rate, corridor), rate, 0.85)
}

export const nailTaps: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.6)
  const tap = (time: number, force: number) => {
    const nail = between(rng, 2100, 3300)
    strike(out, rate, time, force, [[nail, 0.006, 1], [nail * 0.41, 0.012, 0.8], [between(rng, 230, 320), 0.022, 0.6]])
  }
  let time = 0.005
  for (const pace of [0.034, 0.047]) {
    for (let leg = 0; leg < 8; leg++) {
      tap(time, 0.35 + leg * 0.08)
      time += pace * between(rng, 0.8, 1.2)
    }
    time += between(rng, 0.14, 0.24)
  }
  tap(time + between(rng, 0.2, 0.35), 1)
  return finish(echo(out, rate, corridor), rate, 0.85)
}

export const stridulation: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.1, 1.4)
  const out = tape(rate, seconds + 0.15)
  mix(out, level(friction(rate, rng, seconds, 38, 110, [[2500, 4, 1], [4200, 5, 0.9], [880, 6, 0.7]]), 1))
  const words = speak(rate, rng, babble(rng, seconds, 0.13, 9), { pitch: (t) => 310 - (120 * t) / seconds, voicing: 0.7, air: 1.4, rough: 0.9, size: 1.35, slur: 0.03 })
  mix(out, level(words, 0.6))
  shape(out, rate, (t) => swell(t, 0, seconds * 0.7, seconds + 0.02) ** 0.8)
  return finish(echo(saturate(out, 2), rate, corridor), rate, 0.9)
}

export const chitter: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.7)
  let time = 0.005
  for (let click = 0; click < 16; click++) {
    const jaw = between(rng, 1300, 2500)
    strike(out, rate, time, between(rng, 0.4, 0.9), [[jaw, 0.006, 1], [jaw * 1.9, 0.004, 0.6], [between(rng, 300, 420), 0.012, 0.6]])
    time += (0.09 - click * 0.004) * between(rng, 0.7, 1.3)
  }
  const phones = Array.from({ length: 9 }, (_, index): Phone[] => [{ ...pause(0.045), breath: 0.8 }, vowel(index % 2 ? 'i' : 'ae', 0.055, 1 - index * 0.06)]).flat()
  const laugh = speak(rate, rng, phones, { pitch: (t) => 560 - 210 * t, voicing: 1, air: 0.9, rough: 0.75, size: 1.45, slur: 0.012 })
  mix(out, laugh, 1.2, Math.round(time * 0.45 * rate))
  return finish(echo(saturate(out, 1.6), rate, corridor), rate, 0.9)
}

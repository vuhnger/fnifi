import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, level, mix, puff, ramp, type Recipe, shape, strike, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { friction, hall } from '../engine/materials.ts'
import { replay } from '../engine/takes.ts'
import { pause, speak } from './voice.ts'

export const longStep: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 0.8
  const out = tape(rate, seconds + 0.2)
  strike(out, rate, 0.004, 1, [[between(rng, 46, 54), 0.13, 1.5], [between(rng, 88, 104), 0.06, 0.9], [between(rng, 230, 290), 0.02, 0.4]])
  puff(out, rate, rng, 0.004, 0.05, 0.8, 340, 0.7)
  mix(out, friction(rate, rng, 0.55, 26, 70, [[310, 9, 1], [740, 12, 0.6]]), 0.9, Math.round(0.12 * rate))
  const catches = wander(rng, seconds, 55)
  const nails = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0.16, 0.3) * (1 - ramp(t, 0.45, seconds)) * Math.max(0, catches(t)))
  mix(out, filter(nails, rate, 'band', (t) => 2300 - 900 * t, { q: 4 }), 0.75)
  return finish(echo(out, rate, hall), rate, 0.9)
}

export const knuckles: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1)
  for (const time of [0.01, 0.3, 0.64]) {
    const force = between(rng, 0.7, 1)
    strike(out, rate, time, force, [[between(rng, 150, 175), 0.05, 1], [between(rng, 390, 440), 0.022, 0.7], [between(rng, 980, 1150), 0.008, 0.4]])
    puff(out, rate, rng, time, 0.01, force * 0.7, 1500, 0.8)
  }
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const spineCreak: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.7
  const out = tape(rate, seconds + 0.25)
  mix(out, level(friction(rate, rng, seconds, 14, 50, [[420, 8, 1], [960, 10, 0.7], [1850, 12, 0.3]]), 0.8))
  for (let bone = 0; bone < 8; bone++) {
    const pitch = between(rng, 165, 190) * (1 + bone * 0.11)
    const time = 0.02 + (bone / 8) ** 0.75 * seconds
    strike(out, rate, time, between(rng, 0.6, 1), [[pitch, 0.045, 1], [pitch * 2.6, 0.02, 0.8], [pitch * 6.1, 0.007, 0.5]])
    puff(out, rate, rng, time, 0.009, 0.6, 1700, 0.8)
  }
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const hollowMoan: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const speed = between(rng, 0.5, 0.6)
  const take = seed % 2 ? 'groan' : 'dying'
  const chest = replay(take, speed, { endSpeed: speed * 0.65, flutter: 0.05 })(rate, rng)
  const other = replay(take, speed * 1.06, { endSpeed: speed * 0.6, flutter: 0.05 })(rate, rng)
  const seconds = chest.length / rate
  const out = tape(rate, seconds + 0.5)
  mix(mix(out, chest), other, 0.7, Math.round(0.09 * rate))
  shape(out, rate, (t) => ramp(t, 0, 0.2) * (1 - ramp(t, seconds - 0.5, seconds + 0.1)))
  return finish(echo(filter(out, rate, 'low', 1600), rate, hall), rate, 0.95)
}

export const longBreath: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const phones = [
    { ...pause(1.7), breath: 0.5, voice: 0.3, formants: [420, 1050, 2100] as const },
    pause(0.4),
    { ...pause(0.9), breath: 0.3, voice: 0.9, formants: [540, 980, 2000] as const },
  ]
  const gasp = shape(replay('gasp', 0.37, { flutter: 0.05 })(rate, rng), rate, (t) => 1 - ramp(t, 1.55, 1.75))
  const lungs = speak(rate, rng, phones, { pitch: (t) => 52 - 6 * t, voicing: 1, air: 0.8, rough: 0.9, size: 0.68, slur: 0.12 })
  const rattle = wander(rng, 3.2, 24)
  shape(lungs, rate, (t) => (t < 1.7 ? ramp(t, 0, 1.3) : 1 - ramp(t, 2.3, 3)) * (0.75 + 0.45 * rattle(t)))
  return finish(echo(mix(mix(tape(rate, 3.4), level(lungs, 0.7)), level(gasp, 0.8)), rate, hall), rate, 0.85)
}

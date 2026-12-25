import { clamp, TAU } from '../../../shared/common/math.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander } from '../engine/dsp.ts'
import { hall } from '../engine/materials.ts'
import { babble, pause, type Phone, speak, vibrato, vowel } from './voice.ts'

export function bubble(out: Float32Array, rate: number, rng: Rng, time: number, gain: number) {
  const seconds = between(rng, 0.018, 0.04)
  const pitch = between(rng, 320, 720)
  const tone = tape(rate, seconds)
  for (let i = 0; i < tone.length; i++) tone[i] = Math.sin(TAU * pitch * (i / rate) * (1 + (i / tone.length) * 0.9)) * swell(i / rate, 0, 0.004, seconds)
  mix(out, tone, gain, Math.round(time * rate))
}

export const wetClicks: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const clicks = 9 + Math.floor(rng() * 10)
  const slowest = between(rng, 0.13, 0.2)
  const out = tape(rate, clicks * slowest + 0.7)
  let time = 0.02
  for (let click = 0; click < clicks; click++) {
    const force = between(rng, 0.45, 1)
    strike(out, rate, time, force, [[between(rng, 620, 980), 0.008, 1], [between(rng, 1700, 2500), 0.005, 0.8], [140, 0.02, 0.5]])
    puff(out, rate, rng, time, 0.012, force * 0.7, 2600, 1)
    if (rng() < 0.7) bubble(out, rate, rng, time + between(rng, 0.008, 0.03), force * 0.6)
    time += slowest * (1 - 0.78 * Math.sin((Math.PI * click) / clicks)) * between(rng, 0.8, 1.25)
  }
  const rattle = speak(rate, rng, [vowel('oe', time * 0.6, 0.6), vowel('u', time * 0.4, 0.4)], { pitch: (t) => 34 + 9 * swell(t, 0, time / 2, time), voicing: 1, air: 0.7, rough: 0.9, size: 0.72, slur: 0.1 })
  mix(out, rattle, 0.5)
  return finish(echo(saturate(out, 1.8), rate, hall), rate, 0.9)
}

export const inhaledSpeech: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.4, 2.2)
  const strain = wander(rng, seconds + 1, 8)
  const backwards = speak(rate, rng, babble(rng, seconds, 0.17, 5), { pitch: (t) => 235 - 70 * ramp(t, 0, seconds) + strain(t) * 26, voicing: 0.55, air: 1.9, rough: 0.7, size: 0.94, slur: 0.05 }).reverse()
  const length = backwards.length / rate
  shape(backwards, rate, (t) => 0.25 + 0.75 * swell(t, 0, length * 0.85, length))
  const gasp = speak(rate, rng, [{ ...pause(0.32), breath: 1.6, formants: [640, 1500, 2700] }], { pitch: () => 200, voicing: 0, air: 1.8, rough: 0.5, size: 0.9, slur: 0.03 })
  const out = tape(rate, length + 0.8)
  mix(out, backwards)
  mix(out, shape(gasp, rate, (t) => swell(t, 0, 0.25, 0.34)), 1.2, Math.round((length + 0.04) * rate))
  return finish(echo(saturate(filter(out, rate, 'high', 150), 1.4), rate, hall), rate, 0.85)
}

export const bleat: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.5, 2.1)
  const breaking = seconds * between(rng, 0.42, 0.62)
  const flutter = between(rng, 8.5, 11.5)
  const infant = between(rng, 430, 540)
  const strain = wander(rng, seconds + 1, 14)
  const pitch = (t: number) => (t < breaking ? infant * (0.8 + 0.2 * ramp(t, 0, 0.12)) : infant * (1.55 - 1.15 * ramp(t, breaking + 0.08, seconds))) * vibrato(t, flutter, 0.045) * (1 + strain(t) * 0.04)
  const phones: Phone[] = [vowel('e', 0.09, 0.5), vowel('ae', breaking - 0.09), vowel('a', (seconds - breaking) * 0.6), vowel('oe', (seconds - breaking) * 0.4, 0.7), pause(0.06)]
  const young = speak(rate, rng, phones, { pitch, voicing: 1, air: 0.8, rough: 0.3, size: 1.22, slur: 0.04 })
  const old = speak(rate, rng, phones, { pitch: (t) => pitch(t) * 0.252, voicing: 1, air: 0.7, rough: 0.8, size: 0.78, slur: 0.05 })
  const out = tape(rate, seconds + 0.6)
  mix(out, shape(young, rate, (t) => 0.55 + 0.45 * Math.sin(TAU * flutter * t)))
  mix(out, shape(old, rate, (t) => ramp(t, breaking * 0.7, seconds * 0.9)), 1.5)
  return finish(echo(saturate(out, 2), rate, hall), rate, 0.93)
}

export const wrongHum: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const base = between(rng, 118, 150)
  let step = 5
  const notes = Array.from({ length: 6 }, (_, index) => {
    step = clamp(step + [-5, -2, 2, 3][Math.floor(rng() * 4)], -2, 10)
    return { pitch: base * 2 ** (step / 12), seconds: between(rng, 0.34, 0.5) * (index % 3 === 2 ? 1.8 : 1) }
  })
  const total = notes.reduce((sum, { seconds }) => sum + seconds, 0)
  const melody = (t: number) => {
    let end = 0
    return (notes.find(({ seconds }) => t < (end += seconds)) ?? notes[5]).pitch
  }
  const turn = total * between(rng, 0.5, 0.65)
  const sag = (t: number) => 1 - 0.32 * ramp(t, turn, total) ** 2
  let glided = notes[0].pitch
  const glide = (t: number) => (glided += (melody(t) - glided) * 0.05) * sag(t) * vibrato(t, 4.6, 0.012)
  const phones = notes.map(({ seconds }): Phone => ({ ...pause(seconds), formants: [270, 900, 2100], voice: 0.8 }))
  const lips = speak(rate, rng, phones, { pitch: glide, voicing: 1, air: 0.25, rough: 0.15, size: 0.9, slur: 0.06 })
  const other = speak(rate, rng, phones, { pitch: (t) => melody(t) * (1.06 + 0.05 * ramp(t, turn, total)), voicing: 1, air: 0.6, rough: 0.7, size: 1.15, slur: 0.06 })
  const out = tape(rate, total + 0.7)
  mix(out, lips)
  mix(out, shape(other, rate, (t) => ramp(t, turn, total)), 0.8)
  shape(out, rate, (t) => swell(t, 0, 0.15, total + 0.1) ** 0.4)
  return finish(echo(filter(out, rate, 'low', 1700), rate, hall), rate, 0.8)
}

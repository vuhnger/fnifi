import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { echo, filter, finishLoop, mix, ramp, type Recipe, shape, swell, tape, wander } from '../engine/dsp.ts'
import { pause, type Phone, speak, vibrato, vowel } from '../monster/voice.ts'

export type Clip = (rate: number, rng: Rng) => Float32Array

type Order = readonly (readonly [clip: Clip, gain: number, silence: number])[]
type Echoes = Parameters<typeof echo>[2]

const SECONDS = 19
const archive = [[0.053, 0.3], [0.097, 0.24], [0.171, 0.17], [0.263, 0.11]] as const

const gasp: Clip = (rate, rng) => {
  const jerks = Math.floor(between(rng, 2, 5))
  const phones = Array.from({ length: jerks }, (): Phone[] => [{ ...pause(between(rng, 0.09, 0.17)), breath: 1, voice: 0.06, formants: [560, 1780, 2900] }, { ...pause(0.045), breath: 0.15 }]).flat()
  return speak(rate, rng, phones, { pitch: (t) => 380 + t * 160, voicing: 1, air: 1.1, rough: 0.5, size: 1.1, slur: 0.03 })
}

const sob: Clip = (rate, rng) => {
  const bursts = Math.floor(between(rng, 3, 8))
  const open = rng() < 0.5 ? 'ae' : 'oe'
  const phones = Array.from({ length: bursts }, (_, index): Phone[] => {
    const strength = 1 - (0.65 * index) / bursts
    return [{ ...vowel(index % 3 === 2 ? 'a' : open, between(rng, 0.11, 0.21), strength), breath: 0.5 }, { ...pause(between(rng, 0.05, 0.11)), breath: 0.55 * strength }]
  }).flat()
  const seconds = phones.reduce((sum, phone) => sum + phone.seconds, 0)
  const base = between(rng, 330, 430)
  const strain = wander(rng, seconds + 1, 11)
  return speak(rate, rng, phones, { pitch: (t) => base * (1.08 - (0.36 * t) / seconds + strain(t) * 0.09), voicing: 1, air: 0.9, rough: 0.28, size: 1.12, slur: 0.035 })
}

const moan: Clip = (rate, rng) => {
  const seconds = between(rng, 1.3, 2.1)
  const base = between(rng, 300, 360)
  const crack = seconds * between(rng, 0.45, 0.65)
  const strain = wander(rng, seconds + 1, 6)
  const phones = [vowel('u', seconds * 0.2, 0.5), vowel('oe', seconds * 0.45), vowel('u', seconds * 0.35, 0.55), pause(0.1)]
  const pitch = (t: number) => base * (0.86 + 0.3 * swell(t, 0, seconds * 0.35, seconds) + (t > crack && t < crack + 0.08 ? 0.3 : 0) + strain(t) * 0.05) * vibrato(t, 6.1, 0.03 * ramp(t, 0.2, seconds))
  return shape(speak(rate, rng, phones, { pitch, voicing: 1, air: 0.8, rough: 0.2, size: 1.12, slur: 0.07 }), rate, (t) => swell(t, 0, 0.25, seconds + 0.1) ** 0.7)
}

const sniff: Clip = (rate, rng) => {
  const seconds = between(rng, 0.22, 0.4)
  return shape(speak(rate, rng, [{ ...pause(seconds), breath: 0.7, hiss: 0.35, tone: 2600, formants: [300, 1500, 2700] }], { pitch: () => 200, voicing: 0, air: 1, rough: 0, size: 1.1, slur: 0.02 }), rate, (t) => swell(t, 0, seconds * 0.7, seconds + 0.03))
}

const order: Order = [
  [gasp, 0.5, 0.05], [sob, 1, 0.12], [gasp, 0.4, 0.05], [sob, 0.8, 0.7], [sniff, 0.5, 0.9], [moan, 0.7, 0.25], [gasp, 0.55, 0.04], [sob, 0.95, 1.4], [sniff, 0.45, 0.3], [moan, 0.45, 0.6], [gasp, 0.45, 0.1], [sob, 0.65, 0.4],
]

export function joinClips(rate: number, rng: Rng, seconds: number, echoes: Echoes, clips: Order) {
  const out = tape(rate, seconds)
  let start = 0
  for (const [clip, gain, silence] of clips) {
    const layer = clip(rate, rng)
    mix(out, layer, gain, Math.round(start * rate), true)
    start += layer.length / rate + silence * between(rng, 0.8, 1.25)
  }
  filter(out, rate, 'high', 170, { loop: true })
  return echo(out, rate, echoes, true)
}

export const weeping: Recipe = (rate, seed) => finishLoop(joinClips(rate, createRng(seed), SECONDS, archive, order), rate)

import { between, createRng } from '../../../shared/common/rng.ts'
import { filter, finish, finishLoop, mix, puff, type Recipe, saturate, strike, swell, tape, wander } from '../engine/dsp.ts'
import { replay } from '../engine/takes.ts'
import { type Clip, joinClips } from './sobs.ts'
import { hugeHall } from '../monster/throats.ts'
import { consonant, pause, type Phone, speak, vowel } from '../monster/voice.ts'

const SECONDS = 9
const emptyRoom = [[0.031, 0.32], [0.067, 0.24], [0.119, 0.16], [0.187, 0.1]] as const

const mama = (pitch: number, pace: number): Clip => (rate, rng) => {
  const syllable = () => [{ ...consonant('m', rng)[0], seconds: 0.13 * pace }, vowel('ae', 0.3 * pace), vowel('a', 0.12 * pace, 0.5)]
  const phones = [...syllable(), ...syllable()]
  const seconds = phones.reduce((sum, phone) => sum + phone.seconds, 0)
  const strain = wander(rng, seconds + 1, 9)
  return speak(rate, rng, phones, { pitch: (t) => pitch * (1.1 - (0.3 * t) / seconds + strain(t) * 0.05), voicing: 1, air: 0.25, rough: 0.35, size: 1.3, slur: 0.04 })
}

const windingKey: Clip = (rate, rng) => {
  const clicks = 5
  const out = tape(rate, clicks * 0.09 + 0.1)
  for (let i = 0; i < clicks; i++) strike(out, rate, i * 0.09 + between(rng, 0, 0.02), between(rng, 0.2, 0.4), [[2700, 0.006, 1], [4300, 0.003, 0.6], [900, 0.01, 0.4]])
  return out
}

export const childCrying: Recipe = (rate, seed) => {
  const cry = joinClips(rate, createRng(seed), SECONDS, emptyRoom, [
    [replay('sobbing', 1), 0.8, 0.35], [replay('fading', 0.97), 1, 0.7], [replay('sobbing', 0.92), 0.55, 0.9],
  ])
  return finishLoop(cry, rate)
}

export const dollCrying: Recipe = (rate, seed) => {
  const cry = joinClips(rate, createRng(seed), SECONDS, [], [
    [windingKey, 0.8, 0.25], [mama(470, 1), 1, 0.3], [mama(440, 1.15), 0.9, 0.35], [replay('sobbing', 1.3, { flutter: 0.12 }), 0.9, 0.25], [mama(330, 1.6), 0.8, 0.3],
  ])
  filter(filter(cry, rate, 'high', 700, { loop: true }), rate, 'low', 3400, { loop: true })
  return finishLoop(mix(saturate(cry.slice(), 2.6), cry, 0.4), rate)
}

export const giggle: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const beats = 5 + Math.floor(rng() * 4)
  const base = between(rng, 400, 480)
  const phones = Array.from({ length: beats }, (_, beat): Phone[] => [{ ...pause(between(rng, 0.05, 0.08)), breath: 0.8 }, vowel(beat % 3 ? 'i' : 'ae', between(rng, 0.07, 0.11), 1 - (0.5 * beat) / beats)]).flat()
  phones.push(pause(0.12), { ...pause(0.3), breath: 1.3, voice: 0.08, formants: [600, 1900, 3000] })
  const seconds = phones.reduce((sum, phone) => sum + phone.seconds, 0)
  const out = tape(rate, seconds + 0.5)
  mix(out, speak(rate, rng, phones, { pitch: (t) => base * (1.25 - (0.45 * t) / seconds + 0.06 * Math.sin(t * 40)), voicing: 1, air: 0.7, rough: 0.2, size: 1.32, slur: 0.018 }))
  return finish(hugeHall(out, rate), rate, 0.85)
}

export const patter: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const steps = 11 + Math.floor(rng() * 4)
  const out = tape(rate, steps * 0.15 + 1.4)
  let time = 0.01
  for (let step = 0; step <= steps; step++) {
    if (step === steps) time += between(rng, 0.4, 0.7)
    const force = 0.35 + 0.65 * swell(step, 0, steps * 0.7, steps * 1.6)
    strike(out, rate, time, force, [[between(rng, 105, 135), 0.03, 1], [between(rng, 260, 340), 0.014, 0.7]])
    puff(out, rate, rng, time, 0.03, force * 1.4, between(rng, 700, 1000), 0.8)
    time += between(rng, 0.12, 0.155)
  }
  return finish(hugeHall(out, rate), rate, 0.85)
}

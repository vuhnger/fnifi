import { TAU } from '../../shared/math.ts'
import { between, createRng, type Rng } from '../../shared/rng.ts'
import { type Curve, echo, filter, finish, mix, ramp, type Recipe, saturate, shape, swell, tape, wander } from './dsp.ts'
import { hall, room } from './materials.ts'
import { pause, type Phone, speak, vibrato, vowel } from './voice.ts'

type Cords = { ratio: number; gain: number; size: number; rough: number; air: number; late?: number }
type Cry = { phones: Phone[]; pitch: Curve; cords: Cords[]; buzz: Curve; depth: number; edge: number; drive: number; swelling?: Curve; isInhaled?: boolean; taps?: typeof hall | typeof room }

const LOUDEST = 0.98

const lengthOf = (phones: readonly Phone[]) => phones.reduce((sum, { seconds }) => sum + seconds, 0)

function roughen(samples: Float32Array, rate: number, buzz: Curve, depth: number) {
  let turn = 0
  let before = 0
  return shape(samples, rate, (t) => {
    turn += buzz(t) * (t - before)
    before = t
    return 1 - depth * (0.5 + 0.5 * Math.sin(TAU * turn))
  })
}

function cry(rate: number, rng: Rng, { phones, pitch, cords, buzz, depth, edge, drive, swelling, isInhaled = false, taps = room }: Cry) {
  const seconds = lengthOf(phones)
  const out = tape(rate, seconds + 0.55)
  for (const { ratio, gain, size, rough, air, late = 0 } of cords) {
    mix(out, speak(rate, rng, phones, { pitch: (t) => pitch(t) * ratio, voicing: 1, air, rough, size, slur: 0.04 }), gain, Math.round(late * rate))
  }
  if (isInhaled) out.subarray(0, Math.round(seconds * rate)).reverse()
  if (swelling) shape(out, rate, swelling)
  mix(out, filter(out.slice(), rate, 'band', edge, { q: 1 }), 1.9)
  return finish(echo(roughen(saturate(out, drive), rate, buzz, depth), rate, taps), rate, LOUDEST)
}

export const scream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.5, 2)
  const crack = between(rng, 0.5, 0.75) * seconds
  const top = between(rng, 760, 980)
  const strain = wander(rng, seconds + 1, 17)
  const pitch = (t: number) => (top * (0.5 + 0.5 * ramp(t, 0, 0.11)) - 260 * ramp(t, crack, seconds) - (t > crack && t < crack + 0.07 ? top * 0.28 : 0)) * (1 + strain(t) * 0.05) * vibrato(t, 7.3, 0.02)
  const phones = [vowel('ae', 0.12, 0.8), vowel('a', seconds - 0.42), vowel('oe', 0.3, 0.6), pause(0.06)]
  const voice = speak(rate, rng, phones, { pitch, voicing: 1, air: 1.3, rough: 0.42, size: 1.24, slur: 0.04 })
  const under = speak(rate, rng, phones, { pitch: (t) => pitch(t) * 0.749, voicing: 1, air: 0.5, rough: 0.8, size: 1.05, slur: 0.04 })
  const rasp = wander(rng, seconds + 1, 140)
  const out = tape(rate, voice.length / rate + 0.5)
  mix(out, voice)
  mix(out, under, 0.5)
  shape(out, rate, (t) => 0.74 + rasp(t) * 0.42)
  mix(out, filter(out.slice(), rate, 'band', 3100, { q: 1 }), 2)
  return finish(echo(saturate(out, 3.6), rate, room), rate, LOUDEST)
}

export const shriek: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.3, 1.6)
  const breaks = [0.24, 0.47, 0.78].map((at) => at * seconds + between(rng, -0.05, 0.05))
  const top = between(rng, 1180, 1420)
  const strain = wander(rng, seconds + 1, 23)
  const pitch = (t: number) => {
    const isBroken = breaks.some((at) => t > at && t < at + 0.06)
    return top * (0.62 + 0.38 * ramp(t, 0, 0.05)) * (isBroken ? 0.44 : 1) * (1 + strain(t) * 0.09) * (1 + 0.16 * ramp(t, seconds * 0.5, seconds))
  }
  return cry(rate, rng, {
    phones: [vowel('i', 0.1, 0.9), vowel('ae', seconds - 0.25), vowel('i', 0.15, 0.7)], pitch, buzz: (t) => 92 + strain(t) * 30, depth: 0.62, edge: 3700, drive: 4.4,
    cords: [{ ratio: 1, gain: 1, size: 1.34, rough: 0.35, air: 1.6 }, { ratio: 0.531, gain: 0.6, size: 1.12, rough: 0.8, air: 0.6 }],
  })
}

export const bellow: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.7, 2)
  const strain = wander(rng, seconds + 1, 11)
  return cry(rate, rng, {
    phones: [vowel('o', 0.16, 0.9), vowel('aa', seconds * 0.55), vowel('oe', seconds * 0.45 - 0.16)],
    pitch: (t) => (128 + 150 * swell(t, 0, 0.3, seconds * 1.3)) * (1 + strain(t) * 0.12), buzz: (t) => 34 + 14 * ramp(t, 0, seconds), depth: 0.78, edge: 1900, drive: 4.6, taps: hall,
    cords: [{ ratio: 1, gain: 1, size: 0.72, rough: 0.95, air: 0.9 }, { ratio: 0.5, gain: 1, size: 0.58, rough: 0.8, air: 0.4 }, { ratio: 2.98, gain: 0.45, size: 1.1, rough: 0.6, air: 1.4 }],
  })
}

export const inhaledScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.4, 1.7)
  const strain = wander(rng, seconds + 1, 15)
  return cry(rate, rng, {
    phones: [vowel('y', seconds * 0.35, 0.8), vowel('ae', seconds * 0.65)], isInhaled: true,
    pitch: (t) => (980 - 520 * ramp(t, 0, seconds)) * (1 + strain(t) * 0.14), buzz: (t) => 58 + 52 * ramp(t, 0, seconds), depth: 0.7, edge: 2800, drive: 3.4,
    swelling: (t) => ramp(t, 0, 0.04) * (0.3 + 0.7 * ramp(t, 0, seconds * 0.6)),
    cords: [{ ratio: 1, gain: 0.8, size: 1.2, rough: 0.7, air: 3 }, { ratio: 0.72, gain: 0.7, size: 0.9, rough: 0.9, air: 2 }],
  })
}

export const chokedScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const phones = Array.from({ length: 5 }, (_, index) => [vowel(index % 2 ? 'oe' : 'ae', between(rng, 0.14, 0.32)), pause(between(rng, 0.03, 0.08))]).flat()
  const seconds = lengthOf(phones)
  const strain = wander(rng, seconds + 1, 19)
  return cry(rate, rng, {
    phones, pitch: (t) => (strain(t) > 0.25 ? 860 : 330) * (1 + strain(t) * 0.18), buzz: (t) => 41 + 24 * Math.abs(strain(t)), depth: 0.88, edge: 2300, drive: 4,
    cords: [{ ratio: 1, gain: 1, size: 1, rough: 0.95, air: 1.8 }, { ratio: 0.25, gain: 0.8, size: 0.74, rough: 0.7, air: 0.5 }],
  })
}

export const manyScreams: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.6, 1.9)
  const strain = wander(rng, seconds + 1, 13)
  return cry(rate, rng, {
    phones: [vowel('oe', 0.14, 0.9), vowel('a', seconds - 0.44), vowel('ae', 0.3, 0.7)], taps: hall,
    pitch: (t) => 640 * (0.55 + 0.45 * ramp(t, 0, 0.16)) * (1 + strain(t) * 0.08) * vibrato(t, 6.1, 0.03), buzz: () => 71, depth: 0.5, edge: 3000, drive: 3.8,
    cords: [
      { ratio: 1, gain: 1, size: 1.18, rough: 0.5, air: 1 }, { ratio: 1.414, gain: 0.7, size: 1.36, rough: 0.4, air: 1.2, late: 0.06 },
      { ratio: 0.707, gain: 0.8, size: 0.95, rough: 0.8, air: 0.7, late: 0.11 }, { ratio: 0.354, gain: 0.8, size: 0.7, rough: 0.9, air: 0.4, late: 0.03 },
    ],
  })
}

export const fallingScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 2, 2.3)
  const strain = wander(rng, seconds + 1, 9)
  return cry(rate, rng, {
    phones: [vowel('ae', seconds * 0.4), vowel('aa', seconds * 0.35), vowel('u', seconds * 0.25)], taps: hall,
    pitch: (t) => 1150 * 0.13 ** ramp(t, 0.12, seconds) * (1 + strain(t) * 0.07), buzz: (t) => 145 - 112 * ramp(t, 0, seconds), depth: 0.74, edge: 2600, drive: 3.8,
    cords: [{ ratio: 1, gain: 1, size: 1.15, rough: 0.6, air: 1.2 }, { ratio: 0.667, gain: 0.7, size: 0.85, rough: 0.9, air: 0.8 }],
  })
}

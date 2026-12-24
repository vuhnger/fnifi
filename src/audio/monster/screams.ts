import { TAU } from '../../../shared/common/math.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { type Curve, filter, finish, mix, ramp, type Recipe, saturate, shape, swell, tape, wander } from '../engine/dsp.ts'
import { type RecordingName, recordingOf } from '../engine/recordings.ts'
import { type Space, worldize } from '../engine/spaces.ts'

type Layer = { take: RecordingName; speed: Curve; gain: number; late?: number; grit?: number }
type Cry = { seconds: number; layers: Layer[]; buzz: Curve; depth: number; drive: number; space: Space; loudness?: Curve; isReversed?: boolean }

const LOUDEST = 0.98
const ATTACK_SECONDS = 0.006
const RELEASE_SECONDS = 0.16
const SHAKES_PER_SECOND = 85
const PIERCING_HZ = 3100
const HOLD = { from: 0.3, to: 0.72 }

const nearRoom: Space = { size: 0.8, decay: 0.62, tail: 0.3, gain: 0.5 }
const cave: Space = { size: 1.9, decay: 0.8, tail: 0.5, gain: 0.95 }

const men: readonly RecordingName[] = ['man', 'hoarse', 'torn', 'sharp']

const pickMan = (rng: Rng) => men[Math.floor(rng() * men.length)]

function stretchTake(rate: number, rng: Rng, seconds: number, { take, speed, grit = 0.12 }: Layer) {
  const { samples, rate: recordedRate } = recordingOf(take)
  const out = tape(rate, seconds)
  const shake = wander(rng, seconds, SHAKES_PER_SECOND)
  const first = samples.length * HOLD.from
  const last = samples.length * HOLD.to
  let at = 0
  let direction = 1
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const index = Math.floor(at)
    const before = samples[index] ?? 0
    out[i] = before + ((samples[index + 1] ?? 0) - before) * (at - index)
    const step = (speed(t) * (1 + shake(t) * grit) * recordedRate) / rate
    const isEnding = (seconds - t) * rate * step < samples.length - at
    if (at >= last && !isEnding) direction = -1
    else if (at <= first || isEnding) direction = 1
    at += step * direction
  }
  return shape(out, rate, (t) => Math.min(ramp(t, 0, ATTACK_SECONDS), 1 - ramp(t, seconds - RELEASE_SECONDS, seconds)))
}

function roughen(samples: Float32Array, rate: number, buzz: Curve, depth: number) {
  let turn = 0
  let before = 0
  return shape(samples, rate, (t) => {
    turn += buzz(t) * (t - before)
    before = t
    return 1 - depth * (0.5 + 0.5 * Math.sin(TAU * turn))
  })
}

function cry(rate: number, rng: Rng, { seconds, layers, buzz, depth, drive, space, loudness, isReversed = false }: Cry) {
  const out = tape(rate, seconds)
  for (const layer of layers) {
    const { gain, late = 0 } = layer
    mix(out, stretchTake(rate, rng, seconds - late, layer), gain, Math.round(late * rate))
  }
  if (isReversed) out.reverse()
  mix(out, filter(out.slice(), rate, 'band', PIERCING_HZ, { q: 0.8 }), 1.6)
  roughen(saturate(out, drive), rate, buzz, depth)
  if (loudness) shape(out, rate, loudness)
  return finish(worldize(out, rate, space), rate, LOUDEST)
}

export const scream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.5, 1.8)
  const crack = between(rng, 0.4, 0.65) * seconds
  const pace = between(rng, 0.74, 0.95)
  const strain = wander(rng, seconds, 14)
  const speed = (t: number) => pace * (0.8 + 0.3 * ramp(t, 0, 0.12)) * (t > crack && t < crack + 0.09 ? 0.6 : 1) * (1 + strain(t) * 0.08)
  const take = pickMan(rng)
  return cry(rate, rng, {
    seconds, buzz: (t) => 74 + strain(t) * 34, depth: 0.6, drive: 3.4, space: nearRoom,
    layers: [
      { take, speed, gain: 1, grit: 0.16 },
      { take: pickMan(rng), speed: (t) => speed(t) * 0.5, gain: 0.8, grit: 0.3 },
      { take: rng() < 0.5 ? 'deer' : 'lynx', speed: (t) => speed(t) * 1.1, gain: 0.5, late: 0.05, grit: 0.3 },
      { take: 'pig', speed: (t) => speed(t) * 0.8, gain: 0.55, grit: 0.2 },
    ],
  })
}

export const shriek: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.3, 1.6)
  const pace = between(rng, 1.3, 1.55)
  const strain = wander(rng, seconds, 21)
  const speed = (t: number) => pace * (0.72 + 0.28 * ramp(t, 0, 0.05) + 0.3 * ramp(t, seconds * 0.4, seconds)) * (strain(t) > 0.55 ? 0.5 : 1)
  return cry(rate, rng, {
    seconds, buzz: (t) => 105 + strain(t) * 40, depth: 0.66, drive: 4, space: nearRoom,
    layers: [
      { take: 'lynx', speed: (t) => speed(t) * 0.9, gain: 1, grit: 0.26 },
      { take: pickMan(rng), speed, gain: 0.9, grit: 0.2 },
      { take: 'deer', speed: (t) => speed(t) * 1.15, gain: 0.55, grit: 0.34 },
      { take: 'torn', speed: (t) => speed(t) * 0.34, gain: 0.5, grit: 0.2 },
    ],
  })
}

export const bellow: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.9, 2.2)
  const pace = between(rng, 0.42, 0.52)
  const strain = wander(rng, seconds, 9)
  const speed = (t: number) => pace * (0.62 + 0.5 * swell(t, 0, 0.42, seconds * 1.25)) * (1 + strain(t) * 0.12)
  return cry(rate, rng, {
    seconds, buzz: (t) => 38 + 16 * ramp(t, 0, seconds) + strain(t) * 9, depth: 0.62, drive: 4.2, space: cave,
    layers: [
      { take: 'torn', speed, gain: 1, grit: 0.2 },
      { take: pickMan(rng), speed: (t) => speed(t) * 1.51, gain: 0.7, late: 0.07, grit: 0.3 },
      { take: 'pain', speed: (t) => speed(t) * 0.8, gain: 0.9, grit: 0.15 },
      { take: 'pig', speed: (t) => speed(t) * 0.9, gain: 0.7, grit: 0.2 },
      { take: 'wail', speed: (t) => speed(t) * 1.2, gain: 0.35, late: 0.2, grit: 0.3 },
    ],
  })
}

export const inhaledScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.4, 1.7)
  const strain = wander(rng, seconds, 15)
  const speed = (t: number) => between(rng, 0.98, 1) * (1.05 - 0.5 * ramp(t, 0, seconds)) * (1 + strain(t) * 0.12)
  return cry(rate, rng, {
    seconds, isReversed: true, buzz: (t) => 48 + 70 * ramp(t, 0, seconds), depth: 0.7, drive: 3.6, space: nearRoom,
    loudness: (t) => 0.22 + 0.78 * ramp(t, 0, seconds * 0.75) ** 2,
    layers: [
      { take: pickMan(rng), speed, gain: 1, grit: 0.24 },
      { take: 'pig', speed: (t) => speed(t) * 0.7, gain: 0.9, grit: 0.2 },
      { take: 'wail', speed: (t) => speed(t) * 1.4, gain: 0.45, grit: 0.4 },
    ],
  })
}

export const chokedScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.5, 1.8)
  const grip = wander(rng, seconds, 6)
  const strain = wander(rng, seconds, 19)
  const speed = (t: number) => (strain(t) > 0.2 ? 1.15 : 0.55) * (1 + strain(t) * 0.16)
  return cry(rate, rng, {
    seconds, buzz: (t) => 44 + 30 * Math.abs(strain(t)), depth: 0.85, drive: 4, space: nearRoom,
    loudness: (t) => (t < 0.18 ? 1 : ramp(grip(t), -0.3, 0.1)),
    layers: [
      { take: 'torn', speed, gain: 1, grit: 0.36 },
      { take: 'pain', speed: (t) => speed(t) * 0.7, gain: 0.9, grit: 0.3 },
      { take: 'pig', speed, gain: 0.9, grit: 0.2 },
    ],
  })
}

export const manyScreams: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.8, 2.1)
  const throats = [0.52, 0.68, 0.81, 0.97, 1.22].map((pace, index): Layer => {
    const strain = wander(rng, seconds, 8 + index * 3)
    return { take: men[(index + Math.floor(rng() * 2)) % men.length], speed: (t) => pace * (0.85 + 0.2 * ramp(t, 0, 0.4)) * (1 + strain(t) * 0.12), gain: 0.8, late: index * between(rng, 0.02, 0.07), grit: 0.18 }
  })
  return cry(rate, rng, {
    seconds, buzz: () => 67, depth: 0.66, drive: 3.4, space: cave,
    layers: [...throats, { take: 'deer', speed: () => 1.05, gain: 0.6, late: 0.1, grit: 0.2 }, { take: 'wail', speed: () => 0.74, gain: 0.5, late: 0.2, grit: 0.2 }],
  })
}

export const fallingScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 2, 2.3)
  const strain = wander(rng, seconds, 9)
  const speed = (t: number) => 1.3 * 0.24 ** ramp(t, 0.25, seconds) * (1 + strain(t) * 0.09)
  return cry(rate, rng, {
    seconds, buzz: (t) => 130 - 94 * ramp(t, 0, seconds), depth: 0.6, drive: 3.6, space: cave,
    layers: [
      { take: pickMan(rng), speed, gain: 1, grit: 0.18 },
      { take: 'deer', speed: (t) => speed(t) * 1.1, gain: 0.7, grit: 0.24 },
      { take: 'torn', speed: (t) => speed(t) * 0.55, gain: 0.7, late: 0.06, grit: 0.24 },
    ],
  })
}

export const rage: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 1.9, 2.1)
  const breath = between(rng, 0.42, 0.5) * seconds
  const strain = wander(rng, seconds, 12)
  const speed = (t: number) => (t < breath ? 0.58 : 0.74) * (1 + strain(t) * 0.2)
  return cry(rate, rng, {
    seconds, buzz: (t) => 52 + strain(t) * 24, depth: 0.66, drive: 4, space: nearRoom,
    loudness: (t) => 1 - swell(t, breath - 0.06, breath, breath + 0.03),
    layers: [
      { take: pickMan(rng), speed, gain: 1, grit: 0.3 },
      { take: 'pig', speed: (t) => speed(t) * 1.2, gain: 1, grit: 0.2 },
      { take: 'pain', speed: (t) => speed(t) * 0.75, gain: 0.8, grit: 0.3 },
    ],
  })
}

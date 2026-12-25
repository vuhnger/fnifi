import { TAU } from '../../../shared/common/math.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { type Curve, filter, finish, level, mix, ramp, type Recipe, saturate, shape, tape, wander } from '../engine/dsp.ts'
import type { RecordingName } from '../engine/recordings.ts'
import { type Space, worldize } from '../engine/spaces.ts'
import { pickTake, replay } from '../engine/takes.ts'

type Layer = { take: RecordingName; speed: number; endSpeed?: number; gain: number; late?: number }
type Cry = { voices: Layer[]; beneath: Layer[]; buzz: number; space: Space; throat?: Curve }

const LOUDEST = 0.98
const CLEAN = 0.58
const DIRTY = 0.42
const PRESS = 1.7
const DRIVE = 3.6
const TORN = 0.9
const GROWL = 0.3
const FLUTTER = 0.03
const RELEASE_SECONDS = 0.35
const PIERCING_HZ = 3100
const OPEN_HZ = 9000

const nearRoom: Space = { size: 0.8, decay: 0.62, tail: 0.3, gain: 0.3 }
const cave: Space = { size: 1.9, decay: 0.8, tail: 0.5, gain: 0.6 }

function layTakes(rate: number, rng: Rng, layers: readonly Layer[]) {
  const clips = layers.map(({ take, speed, endSpeed, gain, late = 0 }) => ({ samples: replay(take, speed, { endSpeed, flutter: FLUTTER })(rate, rng), gain, start: Math.round(late * rate) }))
  const out = new Float32Array(Math.max(...clips.map(({ samples, start }) => start + samples.length)))
  for (const { samples, gain, start } of clips) mix(out, samples, gain, start)
  return out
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

function cry(rate: number, rng: Rng, { voices, beneath, buzz, space, throat }: Cry) {
  const clean = layTakes(rate, rng, voices)
  const dirty = mix(clean.slice(), layTakes(rate, rng, beneath))
  const seconds = clean.length / rate
  const strain = wander(rng, seconds, 12)
  mix(dirty, filter(dirty.slice(), rate, 'band', PIERCING_HZ, { q: 0.8 }), 0.8)
  const shiver = (t: number) => buzz * (1 + 0.35 * strain(t))
  roughen(saturate(dirty, DRIVE), rate, shiver, TORN)
  const out = mix(mix(tape(rate, seconds), clean, CLEAN), dirty, DIRTY)
  roughen(saturate(level(out, 1), PRESS), rate, shiver, GROWL)
  shape(out, rate, (t) => 1 - ramp(t, seconds - RELEASE_SECONDS, seconds))
  if (throat) filter(shape(out, rate, (t) => 0.12 + 0.88 * throat(t)), rate, 'low', (t) => 420 + (OPEN_HZ - 420) * throat(t) ** 2)
  return finish(worldize(out, rate, space), rate, LOUDEST)
}

export const scream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['perishing', 'horror'])
  const speed = between(rng, 0.94, 1.04)
  return cry(rate, rng, { voices: [{ take, speed, gain: 1 }], beneath: [{ take, speed: speed * 0.5, gain: 0.35 }, { take: 'pig', speed: 0.8, gain: 0.2 }], buzz: 74, space: nearRoom })
}

export const shriek: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['piercing', 'shrill'])
  const speed = between(rng, 1, 1.1)
  return cry(rate, rng, { voices: [{ take, speed, gain: 1 }], beneath: [{ take: 'terror', speed: 1.12, gain: 0.4 }], buzz: 105, space: nearRoom })
}

export const bellow: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['growl', 'groan'])
  const speed = between(rng, 0.8, 0.86)
  return cry(rate, rng, { voices: [{ take, speed, gain: 1 }], beneath: [{ take, speed: speed * 0.6, gain: 0.5 }, { take: 'pig', speed: 0.7, gain: 0.25 }], buzz: 42, space: cave })
}

export const inhaledScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['horror', 'perishing'])
  const breath = between(rng, 0.72, 0.8)
  const voices: Layer[] = [{ take: 'gasp', speed: breath, gain: 0.6 }, { take: 'gasp', speed: breath * 1.2, gain: 0.9, late: 0.62 }, { take, speed: 1.02, gain: 1, late: 1.12 }]
  return cry(rate, rng, { voices, beneath: [{ take: 'gasp', speed: 0.45, gain: 0.5 }], buzz: 60, space: nearRoom })
}

export const chokedScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['rasp', 'sobbed'])
  const grip = wander(rng, 3, 4)
  return cry(rate, rng, {
    voices: [{ take, speed: between(rng, 0.94, 1.02), gain: 1 }], beneath: [{ take: 'gasp', speed: 0.7, gain: 0.5, late: 0.9 }], buzz: 48, space: nearRoom,
    throat: (t) => (t < 0.3 ? 1 : ramp(grip(t), -0.35, 0.25)),
  })
}

export const manyScreams: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const voices = (['agony', 'woman', 'terror', 'shrill', 'wounded'] as const).map((take, index) => ({ take, speed: between(rng, 0.88, 1.1), gain: 0.55, late: index * between(rng, 0.03, 0.1) }))
  return cry(rate, rng, { voices, beneath: [{ take: 'growl', speed: 0.6, gain: 0.4 }], buzz: 67, space: cave })
}

export const fallingScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['falling', 'dying'])
  const speed = between(rng, 1.04, 1.12)
  return cry(rate, rng, { voices: [{ take, speed, endSpeed: speed * 0.62, gain: 1 }], beneath: [{ take, speed: speed * 0.5, endSpeed: speed * 0.3, gain: 0.3 }], buzz: 68, space: cave })
}

export const rage: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const [first, last] = pickTake(seed, [['bark', 'roar'], ['roar', 'bark']])
  const speed = between(rng, 0.92, 1)
  return cry(rate, rng, {
    voices: [{ take: first, speed, gain: 0.9 }, { take: 'gasp', speed: 0.95, gain: 0.45, late: 0.9 }, { take: last, speed: speed * 0.94, gain: 1, late: 1.45 }],
    beneath: [{ take: first, speed: speed * 0.5, gain: 0.4 }, { take: 'pig', speed: 0.9, gain: 0.25 }], buzz: 56, space: nearRoom,
  })
}

export const spiderScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['pig', 'shrill'])
  const speed = between(rng, 1.12, 1.25)
  const legs = between(rng, 11, 15)
  return cry(rate, rng, {
    voices: [{ take, speed, gain: 1 }, { take: 'gasp', speed: 1.4, gain: 0.5, late: 0.95 }], beneath: [{ take: 'rasp', speed: 1.5, gain: 0.4 }], buzz: 118, space: nearRoom,
    throat: (t) => ramp(Math.sin(TAU * legs * t), -0.9, 0.1),
  })
}

export const giantScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['roar', 'wounded'])
  const speed = between(rng, 0.52, 0.58)
  return cry(rate, rng, { voices: [{ take, speed, endSpeed: speed * 0.75, gain: 1 }], beneath: [{ take: 'growl', speed: 0.6, gain: 0.5 }], buzz: 44, space: cave })
}

export const draggerScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['agony', 'wounded'])
  const speed = between(rng, 0.86, 0.94)
  const flood = wander(rng, 4, 17)
  return cry(rate, rng, { voices: [{ take, speed, endSpeed: speed * 0.8, gain: 1 }], beneath: [{ take: 'groan', speed: 0.8, gain: 0.4 }], buzz: 58, space: nearRoom, throat: (t) => 0.3 + 0.7 * ramp(flood(t), -0.4, 0.3) })
}

export const screech: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['shrill', 'woman', 'piercing'])
  const speed = between(rng, 1.08, 1.16)
  const endSpeed = speed * between(rng, 1.14, 1.26)
  return cry(rate, rng, {
    voices: [{ take, speed, endSpeed, gain: 1 }, { take, speed: speed * 1.06, endSpeed: endSpeed * 1.09, gain: 0.55, late: 0.04 }],
    beneath: [{ take: 'terror', speed: 1.3, endSpeed: 1.5, gain: 0.5 }], buzz: 132, space: nearRoom,
  })
}

export const tornScream: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const [low, high] = pickTake(seed, [['agony', 'shrill'], ['wounded', 'piercing']])
  const speed = between(rng, 0.9, 0.98)
  const torn = wander(rng, 4, 13)
  return cry(rate, rng, {
    voices: [{ take: low, speed, gain: 0.9 }, { take: high, speed: speed * 1.1, gain: 1, late: 0.75 }], beneath: [{ take: 'rasp', speed: 0.8, gain: 0.5 }], buzz: 88, space: nearRoom,
    throat: (t) => (t < 0.5 ? 1 : 0.25 + 0.75 * ramp(torn(t), -0.6, 0)),
  })
}

export const wail: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const take = pickTake(seed, ['fading', 'dying'])
  const speed = between(rng, 0.94, 1.02)
  return cry(rate, rng, {
    voices: [{ take, speed, endSpeed: speed * 0.8, gain: 1 }, { take: 'woman', speed: 0.84, endSpeed: 0.7, gain: 0.6, late: 0.3 }], beneath: [{ take: 'groan', speed: 0.7, gain: 0.4 }], buzz: 52, space: cave,
  })
}

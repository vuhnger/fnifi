import { filter, level, mix, saturate, tape } from './dsp.ts'

export type Space = { size: number; decay: number; tail: number; gain: number }

const REFLECTIONS_SECONDS = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617]
const SMEARS_SECONDS = [0.0051, 0.0126, 0.0077]
const SMEAR = 0.6
const DAMPING = 0.35
const SPEAKER = { low: 260, high: 4200, drive: 2.4 }

function throughSpeaker(samples: Float32Array, rate: number) {
  return saturate(level(filter(filter(samples, rate, 'high', SPEAKER.low), rate, 'low', SPEAKER.high), 1), SPEAKER.drive)
}

function reflect(input: Float32Array, rate: number, delaySeconds: number, decay: number) {
  const out = new Float32Array(input.length)
  const delay = Math.round(delaySeconds * rate)
  let dull = 0
  for (let i = 0; i < out.length; i++) {
    dull += (1 - DAMPING) * ((i < delay ? 0 : out[i - delay]) - dull)
    out[i] = input[i] + dull * decay
  }
  return out
}

function smear(samples: Float32Array, rate: number, delaySeconds: number) {
  const delay = Math.round(delaySeconds * rate)
  const held = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const before = i < delay ? 0 : held[i - delay]
    held[i] = samples[i] + before * SMEAR
    samples[i] = before - held[i] * SMEAR
  }
  return samples
}

function fillRoom(samples: Float32Array, rate: number, { size, decay }: Space) {
  const out = new Float32Array(samples.length)
  for (const seconds of REFLECTIONS_SECONDS) mix(out, reflect(samples, rate, seconds * size, decay))
  for (const seconds of SMEARS_SECONDS) smear(out, rate, seconds)
  return out
}

export function worldize(dry: Float32Array, rate: number, space: Space) {
  const out = mix(tape(rate, dry.length / rate + space.tail), level(dry, 1))
  const once = fillRoom(throughSpeaker(out.slice(), rate), rate, space)
  const twice = fillRoom(throughSpeaker(once.slice(), rate), rate, space)
  mix(out, level(once, 1), space.gain * 0.6)
  mix(out, level(twice, 1), space.gain * 0.5)
  const fade = Math.round(space.tail * rate)
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= (i / fade) ** 0.8
  return out
}

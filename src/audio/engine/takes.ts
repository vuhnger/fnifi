import { ramp, tape, wander } from './dsp.ts'
import { type RecordingName, cutRecording } from './recordings.ts'
import type { Clip } from '../oddities/sobs.ts'

export const pickTake = <const T>(seed: number, takes: readonly T[]) => takes[(seed >>> 0) % takes.length]

export const replay = (take: RecordingName, speed: number, { endSpeed = speed, flutter = 0.02 } = {}): Clip => (rate, rng) => {
  const { samples, rate: recordedRate } = cutRecording(take)
  const seconds = (samples.length / recordedRate) * (2 / (speed + endSpeed))
  const out = tape(rate, seconds)
  const drift = wander(rng, seconds + 1, 5)
  let at = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const index = Math.floor(at)
    const before = samples[index] ?? 0
    out[i] = before + ((samples[index + 1] ?? 0) - before) * (at - index)
    at += ((speed + (endSpeed - speed) * ramp(t, 0, seconds)) * (1 + drift(t) * flutter) * recordedRate) / rate
  }
  return out
}

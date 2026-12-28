import type { Rng } from '../../../shared/common/rng.ts'
import { clamp, TAU } from '../../../shared/common/math.ts'

export type Recipe = (rate: number, seed: number) => Float32Array
export type Curve = (time: number) => number
export type Band = 'low' | 'band' | 'high'
export type Mode = readonly [frequency: number, decay: number, gain: number]
export type FilterOptions = { q?: number; loop?: boolean }

const CONTROL_STEP = 24
const SETTLE_SECONDS = 0.35

const INAUDIBLE = 0.001

export const tape = (rate: number, seconds: number) => new Float32Array(Math.round(rate * seconds))

export const ramp = (time: number, start: number, end: number) => clamp((time - start) / (end - start), 0, 1)

export const swell = (time: number, start: number, peak: number, end: number) => Math.min(ramp(time, start, peak), 1 - ramp(time, peak, end))

export const cyclic = (frequency: number, seconds: number) => Math.max(1, Math.round(frequency * seconds)) / seconds

export function whiteNoise(rate: number, seconds: number, rng: Rng) {
  const out = tape(rate, seconds)
  for (let i = 0; i < out.length; i++) out[i] = rng() * 2 - 1
  return out
}

export class StateFilter {
  low = 0
  band = 0
  private readonly rate: number
  private damping = 1
  private first = 0
  private second = 0
  private a1 = 0
  private a2 = 0
  private a3 = 0

  constructor(rate: number) {
    this.rate = rate
  }

  tune(frequency: number, damping: number) {
    const g = Math.tan((Math.PI * frequency) / this.rate)
    this.damping = damping
    this.a1 = 1 / (1 + g * (g + damping))
    this.a2 = g * this.a1
    this.a3 = g * this.a2
  }

  step(input: number) {
    const v3 = input - this.second
    const v1 = this.a1 * this.first + this.a2 * v3
    this.low = this.second + this.a2 * this.first + this.a3 * v3
    this.band = this.damping * v1
    this.first = 2 * v1 - this.first
    this.second = 2 * this.low - this.second
  }
}

const bandOutputs: Record<Band, (state: StateFilter, input: number) => number> = {
  low: (state) => state.low,
  band: (state) => state.band,
  high: (state, input) => input - state.band - state.low,
}

export function filter(samples: Float32Array, rate: number, band: Band, cutoff: number | Curve, { q = 0.707, loop = false }: FilterOptions = {}) {
  const length = samples.length
  const warmup = loop ? Math.min(length, Math.round(rate * SETTLE_SECONDS)) : 0
  const state = new StateFilter(rate)
  const output = bandOutputs[band]
  const cutoffAt = typeof cutoff === 'number' ? () => cutoff : cutoff
  for (let i = -warmup; i < length; i++) {
    const index = i < 0 ? i + length : i
    if (index % CONTROL_STEP === 0 || i === -warmup) state.tune(clamp(cutoffAt(index / rate), 5, rate * 0.45), 1 / q)
    const input = samples[index]
    state.step(input)
    if (i >= 0) samples[index] = output(state, input)
  }
  return samples
}

export function shape(samples: Float32Array, rate: number, curve: Curve) {
  const step = 8
  let from = curve(0)
  for (let start = 0; start < samples.length; start += step) {
    const to = curve((start + step) / rate)
    const end = Math.min(start + step, samples.length)
    for (let i = start; i < end; i++) samples[i] *= from + ((to - from) * (i - start)) / step
    from = to
  }
  return samples
}

export function mix(out: Float32Array, layer: Float32Array, gain = 1, offset = 0, loop = false) {
  const end = loop ? layer.length : Math.min(layer.length, out.length - offset)
  for (let i = 0; i < end; i++) out[(i + offset) % out.length] += layer[i] * gain
  return out
}

export function strike(out: Float32Array, rate: number, time: number, gain: number, modes: readonly Mode[], loop = false) {
  const start = Math.round(time * rate)
  for (const [frequency, decay, level] of modes) {
    if (frequency > rate * 0.45) continue
    const radius = Math.exp(-1 / (decay * rate))
    const omega = (TAU * frequency) / rate
    const feedback = 2 * radius * Math.cos(omega)
    const loss = radius * radius
    const wanted = Math.round(decay * rate * 8)
    const count = Math.min(wanted, loop ? out.length : out.length - start)
    let previous = 0
    let current = gain * level * radius * Math.sin(omega)
    for (let i = 1; i < count; i++) {
      out[(start + i) % out.length] += current
      const next = feedback * current - loss * previous
      previous = current
      current = next
    }
  }
  return out
}

export function puff(out: Float32Array, rate: number, rng: Rng, time: number, seconds: number, gain: number, frequency: number, q = 1, loop = false) {
  const burst = whiteNoise(rate, seconds, rng)
  shape(burst, rate, (t) => Math.min(1, t / 0.0012) * Math.exp((-5 * t) / seconds))
  filter(burst, rate, 'band', frequency, { q })
  return mix(out, burst, gain, Math.round(time * rate), loop)
}

export function hum(out: Float32Array, rate: number, frequency: number | Curve, partials: readonly number[], gain = 1, startPhase = 0) {
  let phase = startPhase
  let step = 0
  for (let i = 0; i < out.length; i++) {
    if (i % 8 === 0) step = (TAU * (typeof frequency === 'number' ? frequency : frequency(i / rate))) / rate
    let value = 0
    for (let n = 0; n < partials.length; n++) if (partials[n] !== 0 && step * (n + 1) < 2.8) value += partials[n] * Math.sin(phase * (n + 1))
    out[i] += value * gain
    phase += step
  }
  return out
}

export function bow(out: Float32Array, rate: number, pitch: Curve, gain = 1, startPhase = 0) {
  let phase = startPhase
  let step = 0
  for (let i = 0; i < out.length; i++) {
    if (i % 16 === 0) step = Math.min(0.45, pitch(i / rate) / rate)
    let value = 2 * phase - 1
    if (phase < step) {
      const edge = phase / step
      value -= edge + edge - edge * edge - 1
    } else if (phase > 1 - step) {
      const edge = (phase - 1) / step
      value -= edge * edge + edge + edge + 1
    }
    out[i] += value * gain
    phase += step
    if (phase >= 1) phase -= 1
  }
  return out
}

export function saturate(samples: Float32Array, drive: number) {
  const scale = 1 / Math.tanh(drive)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i] * drive) * scale
  return samples
}

export function echo(samples: Float32Array, rate: number, taps: readonly (readonly [seconds: number, gain: number])[], loop = false) {
  const wet = filter(samples.slice(), rate, 'low', 2600, { loop })
  for (const [seconds, gain] of taps) mix(samples, wet, gain, Math.round(seconds * rate), loop)
  return samples
}

function findPeak(samples: Float32Array) {
  let peak = 0
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
  return peak
}

export function level(samples: Float32Array, peak: number) {
  const scale = peak / Math.max(1e-6, findPeak(samples))
  for (let i = 0; i < samples.length; i++) samples[i] *= scale
  return samples
}

function trimSilence(samples: Float32Array, rate: number) {
  const floor = findPeak(samples) * INAUDIBLE
  return samples.slice(0, samples.findLastIndex((sample) => Math.abs(sample) > floor) + Math.round(rate * 0.03))
}

export function finish(untrimmed: Float32Array, rate: number, peak = 0.9) {
  const samples = trimSilence(filter(untrimmed, rate, 'high', 24), rate)
  const fade = Math.min(samples.length, Math.round(rate * 0.03))
  for (let i = 0; i < fade; i++) samples[samples.length - 1 - i] *= i / fade
  return level(samples, peak)
}

export const finishLoop = (samples: Float32Array, rate: number, peak = 0.8) => level(filter(samples, rate, 'high', 24, { loop: true }), peak)

export function wander(rng: Rng, seconds: number, rate: number): Curve {
  const points = Array.from({ length: Math.ceil(seconds * rate) + 2 }, () => rng() * 2 - 1)
  return (time) => {
    const at = clamp(time * rate, 0, points.length - 1.001)
    const index = Math.floor(at)
    const blend = at - index
    const smooth = blend * blend * (3 - 2 * blend)
    return points[index] + (points[index + 1] - points[index]) * smooth
  }
}

export function drift(rng: Rng, seconds: number, cycles: number): Curve {
  const waves = Array.from({ length: 3 }, (_, index) => ({ turns: cycles + index * (1 + Math.floor(rng() * 2)), phase: rng() * TAU }))
  return (time) => waves.reduce((sum, { turns, phase }) => sum + Math.sin((TAU * turns * time) / seconds + phase), 0) / 3
}

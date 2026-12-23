import { between, pick, type Rng } from '../../shared/rng.ts'
import { type Curve, tape } from './dsp.ts'
import { clamp, TAU } from '../../shared/math.ts'

export type Phone = { seconds: number; formants: readonly [number, number, number]; voice: number; breath: number; hiss: number; tone: number }
export type Throat = { pitch: Curve; voicing: number; air: number; rough: number; size: number; slur: number }

const FRAME_SECONDS = 0.0025

const vowels: Record<string, readonly [number, number, number]> = {
  a: [700, 1150, 2500], e: [420, 1950, 2550], i: [290, 2200, 2900], o: [460, 850, 2400], u: [320, 750, 2250], y: [290, 1800, 2250], oe: [430, 1450, 2250], aa: [540, 920, 2400], ae: [640, 1650, 2450],
}
const vowelNames = Object.keys(vowels)

const quiet = { voice: 0, breath: 0, hiss: 0, tone: 3000 }

export const pause = (seconds: number): Phone => ({ ...quiet, seconds, formants: [480, 1300, 2400] })

export const vowel = (name: string, seconds: number, voice = 1): Phone => ({ ...quiet, seconds, formants: vowels[name], voice, breath: 0.25 })

const consonants: Record<string, (rng: Rng) => Phone[]> = {
  s: (rng) => [{ ...quiet, seconds: between(rng, 0.07, 0.13), formants: [320, 1700, 2600], hiss: 0.5, tone: 5400 }],
  sh: (rng) => [{ ...quiet, seconds: between(rng, 0.08, 0.14), formants: [320, 1800, 2500], hiss: 0.55, tone: 2900 }],
  f: (rng) => [{ ...quiet, seconds: between(rng, 0.05, 0.09), formants: [320, 1100, 2300], hiss: 0.2, tone: 4200 }],
  t: () => [pause(0.045), { ...quiet, seconds: 0.018, formants: [350, 1750, 2650], hiss: 0.8, tone: 3900 }],
  k: () => [pause(0.05), { ...quiet, seconds: 0.024, formants: [350, 1700, 2100], hiss: 0.75, tone: 1800 }],
  p: () => [pause(0.05), { ...quiet, seconds: 0.012, formants: [350, 800, 2200], hiss: 0.6, tone: 800 }],
  m: (rng) => [{ ...quiet, seconds: between(rng, 0.06, 0.12), formants: [250, 950, 2200], voice: 0.5 }],
  n: (rng) => [{ ...quiet, seconds: between(rng, 0.05, 0.09), formants: [260, 1450, 2450], voice: 0.5 }],
  l: (rng) => [{ ...quiet, seconds: between(rng, 0.05, 0.08), formants: [340, 1150, 2650], voice: 0.6 }],
  r: () => [0, 1].flatMap(() => [{ ...quiet, seconds: 0.024, formants: [420, 1350, 1900] as const, voice: 0.25 }, { ...quiet, seconds: 0.026, formants: [420, 1350, 1900] as const, voice: 0.8 }]),
}
const consonantNames = Object.keys(consonants)

export function babble(rng: Rng, seconds: number, syllableSeconds: number, phraseSyllables: number): Phone[] {
  const phones: Phone[] = []
  let left = seconds
  let syllable = 0
  const add = (phone: Phone) => {
    phones.push(phone)
    left -= phone.seconds
  }
  while (left > syllableSeconds * 1.6) {
    for (const phone of consonants[pick(rng, consonantNames)](rng)) add(phone)
    add(vowel(pick(rng, vowelNames), syllableSeconds * between(rng, 0.45, 1.35), between(rng, 0.7, 1)))
    if (rng() < 0.3) add(consonants[pick(rng, ['n', 'm', 's', 'l'])](rng)[0])
    syllable++
    if (syllable % phraseSyllables === 0) add(pause(syllableSeconds * between(rng, 1, 2.6)))
  }
  return phones
}

function track(phones: readonly Phone[], frames: number, size: number, slur: number) {
  const names = ['f1', 'f2', 'f3', 'voice', 'breath', 'hiss', 'tone'] as const
  const values = Object.fromEntries(names.map((name) => [name, new Float32Array(frames)])) as Record<(typeof names)[number], Float32Array>
  const slow = 1 - Math.exp(-FRAME_SECONDS / slur)
  const quick = 1 - Math.exp(-FRAME_SECONDS / 0.007)
  const first = phones[0].formants
  const now = { f1: first[0], f2: first[1], f3: first[2], voice: 0, breath: 0, hiss: 0, tone: phones[0].tone }
  let index = 0
  let end = phones[0].seconds
  for (let frame = 0; frame < frames; frame++) {
    const time = frame * FRAME_SECONDS
    while (index < phones.length && time >= end) end += phones[++index]?.seconds ?? 0
    const phone = phones[index] ?? pause(1)
    now.f1 += (phone.formants[0] * size - now.f1) * slow
    now.f2 += (phone.formants[1] * size - now.f2) * slow
    now.f3 += (phone.formants[2] * size - now.f3) * slow
    now.voice += (phone.voice - now.voice) * quick
    now.breath += (phone.breath - now.breath) * quick
    now.hiss += (phone.hiss - now.hiss) * quick
    now.tone = phone.hiss > 0 ? phone.tone : now.tone
    for (const name of names) values[name][frame] = now[name]
  }
  return values
}

const glottis = (phase: number) => (phase < 0.42 ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / 0.42) : phase < 0.6 ? Math.cos((Math.PI * (phase - 0.42)) / 0.36) : 0)

const widths = [90, 120, 170, 260, 900]
const levels = [1, 0.62, 0.4, 0.22, 1]

export function speak(rate: number, rng: Rng, phones: readonly Phone[], throat: Throat) {
  const out = tape(rate, phones.reduce((sum, { seconds }) => sum + seconds, 0) + 0.06)
  const frameLength = Math.max(1, Math.round(FRAME_SECONDS * rate))
  const frames = track(phones, Math.ceil(out.length / frameLength) + 1, throat.size, throat.slur)
  const count = widths.length
  const first = new Float64Array(count)
  const second = new Float64Array(count)
  const a1 = new Float64Array(count)
  const a2 = new Float64Array(count)
  const a3 = new Float64Array(count)
  const damping = new Float64Array(count)
  const tune = (index: number, frequency: number) => {
    const center = clamp(frequency, 60, rate * 0.44)
    const g = Math.tan((Math.PI * center) / rate)
    damping[index] = widths[index] / center
    a1[index] = 1 / (1 + g * (g + damping[index]))
    a2[index] = g * a1[index]
    a3[index] = g * a2[index]
  }
  let phase = 0
  let flow = 0
  let step = 0
  let wobble = 1
  let force = 1
  let odd = false
  let voice = 0
  let breath = 0
  let hiss = 0
  for (let i = 0; i < out.length; i++) {
    if (i % frameLength === 0) {
      const frame = i / frameLength
      tune(0, frames.f1[frame])
      tune(1, frames.f2[frame])
      tune(2, frames.f3[frame])
      tune(3, 3500 * throat.size)
      tune(4, frames.tone[frame])
      voice = frames.voice[frame] * throat.voicing
      breath = frames.breath[frame] * throat.air + frames.voice[frame] * throat.air * 0.35
      hiss = frames.hiss[frame]
      step = throat.pitch(i / rate) / rate
    }
    phase += step * wobble
    if (phase >= 1) {
      phase -= 1
      odd = !odd
      wobble = 1 + (rng() - 0.5) * (0.018 + throat.rough * 0.16)
      force = (1 - rng() * (0.08 + throat.rough * 0.5)) * (odd ? 1 - throat.rough * 0.45 : 1)
    }
    const next = glottis(phase) * force
    const pulse = ((next - flow) / Math.max(step, 0.001)) * 0.16
    flow = next
    const air = rng() * 2 - 1
    const source = pulse * voice + air * breath * (0.45 + next * 0.55)
    let sum = 0
    for (let n = 0; n < count; n++) {
      const input = n === count - 1 ? air * hiss : n % 2 === 0 ? source : -source
      const v3 = input - second[n]
      const v1 = a1[n] * first[n] + a2[n] * v3
      const v2 = second[n] + a2[n] * first[n] + a3[n] * v3
      first[n] = 2 * v1 - first[n]
      second[n] = 2 * v2 - second[n]
      sum += damping[n] * v1 * levels[n]
    }
    out[i] = sum
  }
  return out
}

export const vibrato = (time: number, speed: number, depth: number) => 1 + Math.sin(TAU * speed * time) * depth

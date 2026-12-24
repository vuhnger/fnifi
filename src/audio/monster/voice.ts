import { between, pick, type Rng } from '../../../shared/common/rng.ts'
import { type Curve, StateFilter, tape } from '../engine/dsp.ts'
import { clamp, TAU } from '../../../shared/common/math.ts'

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
export const consonant = (name: string, rng: Rng) => consonants[name](rng)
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

const flowAt = (phase: number) => (phase < 0.42 ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / 0.42) : phase < 0.6 ? Math.cos((Math.PI * (phase - 0.42)) / 0.36) : 0)

class Glottis {
  flow = 0
  pulse = 0
  private phase = 0
  private wobble = 1
  private force = 1
  private isOdd = false
  private readonly rng: Rng
  private readonly rough: number

  constructor(rng: Rng, rough: number) {
    this.rng = rng
    this.rough = rough
  }

  step(cycles: number) {
    this.phase += cycles * this.wobble
    if (this.phase >= 1) this.startCycle()
    const flow = flowAt(this.phase) * this.force
    this.pulse = ((flow - this.flow) / Math.max(cycles, 0.001)) * 0.16
    this.flow = flow
  }

  private startCycle() {
    this.phase -= 1
    this.isOdd = !this.isOdd
    this.wobble = 1 + (this.rng() - 0.5) * (0.018 + this.rough * 0.16)
    this.force = (1 - this.rng() * (0.08 + this.rough * 0.5)) * (this.isOdd ? 1 - this.rough * 0.45 : 1)
  }
}

const HISS = { width: 900, level: 1, sign: 1 }
const formantBands = [
  { width: 90, level: 1, sign: 1 },
  { width: 120, level: 0.62, sign: -1 },
  { width: 170, level: 0.4, sign: 1 },
  { width: 260, level: 0.22, sign: -1 },
]

function createResonator(rate: number, { width, level, sign }: typeof HISS) {
  const state = new StateFilter(rate)
  return {
    tune(frequency: number) {
      const center = clamp(frequency, 60, rate * 0.44)
      state.tune(center, width / center)
    },
    resonate(input: number) {
      state.step(sign * input)
      return state.band * level
    },
  }
}

export function speak(rate: number, rng: Rng, phones: readonly Phone[], throat: Throat) {
  const out = tape(rate, phones.reduce((sum, { seconds }) => sum + seconds, 0) + 0.06)
  const frameLength = Math.max(1, Math.round(FRAME_SECONDS * rate))
  const frames = track(phones, Math.ceil(out.length / frameLength) + 1, throat.size, throat.slur)
  const formants = formantBands.map((band) => createResonator(rate, band))
  const hiss = createResonator(rate, HISS)
  const glottis = new Glottis(rng, throat.rough)
  for (let start = 0, frame = 0; start < out.length; start += frameLength, frame++) {
    const centers = [frames.f1[frame], frames.f2[frame], frames.f3[frame], 3500 * throat.size]
    formants.forEach((formant, index) => formant.tune(centers[index]))
    hiss.tune(frames.tone[frame])
    const voice = frames.voice[frame] * throat.voicing
    const breath = frames.breath[frame] * throat.air + frames.voice[frame] * throat.air * 0.35
    const cycles = throat.pitch(start / rate) / rate
    const end = Math.min(start + frameLength, out.length)
    for (let i = start; i < end; i++) {
      glottis.step(cycles)
      const air = rng() * 2 - 1
      const source = glottis.pulse * voice + air * breath * (0.45 + glottis.flow * 0.55)
      let sum = 0
      for (const formant of formants) sum += formant.resonate(source)
      out[i] = sum + hiss.resonate(air * frames.hiss[frame])
    }
  }
  return out
}

export const vibrato = (time: number, speed: number, depth: number) => 1 + Math.sin(TAU * speed * time) * depth

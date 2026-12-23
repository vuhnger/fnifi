import { between, createRng } from '../../shared/rng.ts'
import { cyclic, drift, echo, filter, finish, finishLoop, mix, puff, ramp, type Recipe, saturate, shape, swell, tape, wander, whiteNoise } from './dsp.ts'
import { babble, pause, type Phone, speak, vibrato, vowel } from './voice.ts'

const room = [[0.021, 0.18], [0.043, 0.14], [0.077, 0.1]] as const

export const whisper: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const phones = babble(rng, between(rng, 1.7, 2.6), 0.15, 5)
  const dry = speak(rate, rng, phones, { pitch: () => 90, voicing: 0, air: 1.6, rough: 0, size: between(rng, 0.92, 1.12), slur: 0.022 })
  const out = tape(rate, dry.length / rate + 0.25)
  mix(out, dry)
  const double = speak(rate, rng, phones, { pitch: () => 90, voicing: 0, air: 1.2, rough: 0, size: 0.86, slur: 0.03 })
  mix(out, double, 0.55, Math.round(rate * 0.037))
  return finish(filter(out, rate, 'high', 260), rate, 0.7)
}

export const mumble: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 2, 3)
  const melody = wander(rng, seconds + 1, 2.6)
  const base = between(rng, 66, 80)
  const dry = speak(rate, rng, babble(rng, seconds, 0.19, 4), { pitch: (t) => base * (1.14 - (0.24 * t) / seconds + melody(t) * 0.13), voicing: 1, air: 0.35, rough: 0.34, size: 0.83, slur: 0.045 })
  const chest = filter(dry.slice(), rate, 'low', 170, { q: 1.2 })
  const out = tape(rate, dry.length / rate + 0.25)
  mix(out, filter(dry, rate, 'low', 1500), 1)
  mix(out, chest, 0.6)
  return finish(echo(saturate(out, 0.7), rate, room), rate, 0.85)
}

export const rage: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const phones: Phone[] = [vowel('oe', 0.07, 0.5), vowel('ae', between(rng, 0.3, 0.42)), vowel('a', between(rng, 0.5, 0.7)), vowel('o', 0.26, 0.8), pause(0.09), vowel('u', 0.05), vowel('a', between(rng, 0.42, 0.62)), vowel('oe', 0.2, 0.55), pause(0.1)]
  const seconds = phones.reduce((sum, phone) => sum + phone.seconds, 0)
  const strain = wander(rng, seconds + 1, 9)
  const pitch = (t: number) => (105 + 95 * swell(t, 0, seconds * 0.35, seconds * 1.15)) * (1 + strain(t) * 0.07)
  const high = speak(rate, rng, phones, { pitch, voicing: 1, air: 1, rough: 0.75, size: 0.88, slur: 0.05 })
  const low = speak(rate, rng, phones, { pitch: (t) => pitch(t) * 0.503, voicing: 1, air: 0.4, rough: 0.6, size: 0.7, slur: 0.06 })
  const out = tape(rate, high.length / rate + 0.45)
  mix(out, high)
  mix(out, low, 0.75)
  mix(out, filter(out.slice(), rate, 'band', 2500, { q: 0.9 }), 1.8)
  return finish(echo(saturate(out, 3.2), rate, room), rate, 0.97)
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
  return finish(echo(saturate(out, 3.6), rate, room), rate, 0.98)
}

export const breathing: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 6.6)
  const shiver = drift(rng, 6.6, 46)
  for (let cycle = 0; cycle < 3; cycle++) {
    const start = cycle * 2.2 + between(rng, 0, 0.12)
    const inward = between(rng, 0.72, 0.88)
    const outward = between(rng, 0.85, 1)
    const inhale: Phone[] = [{ ...pause(inward), breath: 1, formants: [560, 1720, 2850] }]
    const exhale: Phone[] = [{ ...pause(outward * 0.35), breath: 1, voice: 0.05, formants: [690, 1250, 2500] }, { ...pause(outward * 0.65), breath: 0.8, voice: cycle === 1 ? 0.1 : 0.02, formants: [470, 1080, 2300] }]
    const pitch = (t: number) => 210 - t * 40
    const drawn = speak(rate, rng, inhale, { pitch, voicing: 0, air: 1, rough: 0.4, size: 1.08, slur: 0.06 })
    const released = speak(rate, rng, exhale, { pitch, voicing: 1, air: 1, rough: 0.6, size: 1.02, slur: 0.09 })
    mix(out, shape(drawn, rate, (t) => swell(t, 0, inward * 0.72, inward + 0.05) ** 1.3 * (1 + 0.3 * Math.sin(t * 52))), 0.75, Math.round(start * rate))
    mix(out, shape(released, rate, (t) => swell(t, 0, outward * 0.16, outward + 0.05) ** 1.2), 1, Math.round((start + inward + 0.08) * rate))
  }
  shape(out, rate, (t) => 1 + shiver(t) * 0.45)
  return finishLoop(filter(out, rate, 'high', 180, { loop: true }), rate, 0.75)
}

export const lecture: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 13
  const melody = wander(rng, seconds + 2, 1.5)
  const wrong = wander(rng, seconds + 2, 0.7)
  const pitch = (t: number) => 96 * (1 + melody(t) * 0.09 + Math.max(0, wrong(t)) ** 3 * 0.75)
  const spoken = speak(rate, rng, babble(rng, seconds, 0.2, 7), { pitch, voicing: 1, air: 0.3, rough: 0.12, size: 0.93, slur: 0.05 }).reverse()
  const out = tape(rate, seconds + 1)
  mix(out, spoken)
  filter(filter(out, rate, 'high', 280, { loop: true }), rate, 'low', 2700, { q: 1.3, loop: true })
  saturate(out, 1.5)
  hall(out, rate)
  return finishLoop(out, rate, 0.75)
}

export const hall = (out: Float32Array, rate: number) => echo(out, rate, [[0.061, 0.4], [0.113, 0.33], [0.187, 0.25], [0.271, 0.19], [0.397, 0.12]], true)

export const cough: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.6)
  const size = between(rng, 0.88, 1.06)
  let time = 0.01
  for (let burst = 0; burst < 2 + Math.floor(rng() * 2); burst++) {
    const length = between(rng, 0.17, 0.26)
    const phones: Phone[] = [{ ...vowel('oe', 0.05, 0.5), breath: 1.6 }, { ...vowel('a', length, 0.35), breath: 0.9 }]
    const bark = speak(rate, rng, phones, { pitch: (t) => 150 - t * 190, voicing: 1, air: 1.7, rough: 0.8, size, slur: 0.02 })
    mix(out, shape(bark, rate, (t) => Math.min(1, t / 0.004) * Math.exp(-t * 13)), between(rng, 0.7, 1), Math.round(time * rate))
    puff(out, rate, rng, time, 0.03, 0.5, 1100, 0.8)
    time += length + between(rng, 0.09, 0.2)
  }
  hall(out, rate)
  return finish(out, rate, 0.75)
}

export const applause: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.6
  const out = tape(rate, seconds + 0.7)
  const hands = Array.from({ length: 14 }, () => {
    const clap = tape(rate, 0.05)
    puff(clap, rate, rng, 0, 0.045, 1, between(rng, 750, 2100), between(rng, 0.9, 2))
    return clap
  })
  for (const [person, clap] of hands.entries()) {
    const gap = cyclic(between(rng, 3.4, 4.8), 1)
    let time = rng() * 0.7
    while (time < seconds) {
      mix(out, clap, between(rng, 0.35, 0.8) * (person < 3 ? 1.3 : 0.7) * ramp(time, -0.2, 0.9), Math.round(time * rate))
      mix(out, hands[(person + 5) % hands.length], between(rng, 0.1, 0.3) * ramp(time, 0, 1), Math.round((time + rng() * 0.12) * rate))
      time += (1 / gap) * between(rng, 0.86, 1.14)
    }
  }
  mix(out, filter(shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0, 1.4)), rate, 'band', 1300, { q: 0.6 }), 0.06)
  hall(out, rate)
  return finish(out, rate, 0.75)
}

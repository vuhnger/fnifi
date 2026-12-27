import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { type Curve, finish, mix, type Recipe, saturate, tape } from '../engine/dsp.ts'
import { type Space, worldize } from '../engine/spaces.ts'
import { pickTake, replay } from '../engine/takes.ts'
import { hugeHall } from '../monster/throats.ts'
import { consonant, pause, type Phone, speak, vowel } from '../monster/voice.ts'

const tiledRoom: Space = { size: 1.2, decay: 0.72, tail: 0.35, gain: 0.35 }

const breathe = (next: Phone): Phone => ({ ...next, seconds: 0.07, voice: 0, breath: 1.3 })

const say = (words: (rng: Rng) => Phone[], pitch: Curve, seconds: number): Recipe => (rate, seed) => {
  const rng = createRng(seed)
  const voice = between(rng, 0.85, 1.2)
  const out = tape(rate, seconds)
  mix(out, speak(rate, rng, words(rng), { pitch: (time) => pitch(time) * voice, voicing: 1, air: 0.35, rough: 0.2, size: between(rng, 0.94, 1.1), slur: 0.028 }), 1, Math.round(0.01 * rate))
  hugeHall(out, rate)
  return finish(out, rate, 0.85)
}

const here = [breathe(vowel('i', 0)), vowel('i', 0.17), vowel('ae', 0.16, 0.8)]

export const shoutCome = say((rng) => [...consonant('k', rng), vowel('a', 0.13), ...consonant('m', rng), ...here], (time) => 170 + 60 * Math.sin(time * 6), 1.3)
export const shoutDanger = say((rng) => [breathe(vowel('i', 0)), vowel('i', 0.1), ...consonant('s', rng), ...here], (time) => 250 - time * 90, 1.3)
export const shoutHelp = say((rng) => [breathe(vowel('ae', 0)), vowel('ae', 0.17), ...consonant('l', rng), ...consonant('p', rng), ...consonant('m', rng), vowel('i', 0.26)], (time) => 290 - time * 110, 1.4)
export const sixSeven = say((rng) => [...consonant('s', rng), vowel('i', 0.11), ...consonant('k', rng), ...consonant('s', rng), pause(0.1), ...consonant('s', rng), vowel('e', 0.12), ...consonant('f', rng).map((phone) => ({ ...phone, voice: 0.5 })), vowel('e', 0.09), ...consonant('n', rng)], (time) => 200 + 50 * Math.sin(time * 9), 1.2)
export const shoutRow = say((rng) => [...consonant('r', rng), vowel('o', 0.3)], (time) => 150 - time * 50, 0.9)
export const shoutQuiet = say((rng) => consonant('sh', rng).map((phone) => ({ ...phone, seconds: between(rng, 0.5, 0.7) })), () => 120, 1.2)

export const agony: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const speed = between(rng, 0.96, 1.06)
  const voice = replay(pickTake(seed, ['agony', 'wounded', 'terror', 'dying']), speed, { endSpeed: speed * 0.94 })(rate, rng)
  return finish(worldize(saturate(voice, 1.5), rate, tiledRoom), rate, 0.98)
}

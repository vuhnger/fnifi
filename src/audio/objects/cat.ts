import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, finish, level, ramp, type Recipe, saturate, shape, swell, wander } from '../engine/dsp.ts'
import { pause, type Phone, speak, vibrato } from '../monster/voice.ts'

const steel = [[0.011, 0.2], [0.027, 0.13], [0.061, 0.07]] as const

const mouth = (seconds: number, formants: Phone['formants'], voice: number, breath: number): Phone => ({ ...pause(seconds), formants, voice, breath })

export const meow: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.7, 1.1)
  const top = between(rng, 610, 740)
  const peak = seconds * between(rng, 0.3, 0.45)
  const strain = wander(rng, seconds + 1, 9)
  const phones = [
    mouth(seconds * 0.09, [420, 1500, 3300], 0.35, 0.05),
    mouth(seconds * 0.2, [720, 2700, 3900], 0.8, 0.15),
    mouth(seconds * 0.38, [1350, 2350, 4100], 1, 0.3),
    mouth(seconds * 0.33, [820, 1350, 3500], 0.75, 0.25),
    pause(0.06),
  ]
  const pitch = (t: number) => top * (0.68 + 0.32 * swell(t, 0, peak, seconds * 1.25)) * vibrato(t, 7, 0.018 * ramp(t, peak, seconds)) * (1 + strain(t) * 0.025)
  const voice = speak(rate, rng, phones, { pitch, voicing: 1, air: 0.6, rough: 0.14, size: 1, slur: 0.045 })
  saturate(level(voice, 1), 2.6)
  shape(voice, rate, (t) => swell(t, 0, seconds * 0.3, seconds + 0.05) ** 0.6)
  return finish(echo(voice, rate, steel), rate, 0.85)
}

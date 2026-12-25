import { distance } from '../../../shared/common/math.ts'
import type { InvigilatorState, InvigilatorView } from '../../../shared/game/state.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, type Recipe, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { corridor, room } from '../engine/materials.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

type Sound = readonly [name: OneShotName, gain: number, rate: number]

const TAP_EVERY = 0.62
const GAIT = [1, 0.96, 1.03, 0.98]
export const HUSH_RATE = 0.65
const HURRIED_SPEED = 3
const MOUTH_HEIGHT = 1.45

const stateSounds: Partial<Record<InvigilatorState, readonly Sound[]>> = {
  listen: [['caneTap', 0.6, 0.8]],
  rush: [['inhaledSpeech', 0.9, 1.15]],
  strike: [['hush', 1.3, HUSH_RATE]],
}

export const caneTap: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.22)
  const shaft = between(rng, 1050, 1250)
  strike(out, rate, 0.003, 1, [[shaft, 0.016, 1], [shaft * 2.3, 0.009, 0.8], [shaft * 0.31, 0.022, 0.7]])
  strike(out, rate, between(rng, 0.05, 0.07), 0.25, [[shaft * 1.1, 0.012, 1]])
  puff(out, rate, rng, 0.003, 0.006, 1.2, 3600, 0.9)
  return finish(echo(out, rate, corridor), rate, 0.85)
}

export const hush: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 0.44
  const air = whiteNoise(rate, seconds, rng)
  const out = tape(rate, seconds + 0.06)
  const envelope = (t: number) => swell(t, 0, 0.07, seconds) * (1 + 0.12 * Math.sin(t * 245))
  mix(out, shape(filter(air.slice(), rate, 'band', (t) => 5000 - 1600 * t, { q: 1.7 }), rate, envelope), 1)
  mix(out, shape(filter(air, rate, 'band', 8200, { q: 1.4 }), rate, envelope), 0.5)
  return finish(echo(out, rate, room), rate, 0.85)
}

export class InvigilatorSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private previous: InvigilatorView | null = null
  private walked = 0
  private taps = 0

  constructor(engine: Pick<AudioEngine, 'play'>) {
    this.engine = engine
  }

  update(invigilator: InvigilatorView | null, listener: Listener) {
    const { previous } = this
    this.previous = invigilator
    if (!invigilator) return
    const occluded = occlusionBetween(listener, invigilator)
    if (previous && previous.state !== invigilator.state) {
      for (const [name, gain, rate] of stateSounds[invigilator.state] ?? []) this.engine.play(name, { ...spotAbove(invigilator, name === 'caneTap' ? 0 : MOUTH_HEIGHT), gain, rate, occluded })
    }
    if (previous?.floor === invigilator.floor) this.walk(invigilator, distance(invigilator, previous), occluded)
  }

  private walk(invigilator: InvigilatorView, metres: number, occluded: number) {
    this.walked += Math.min(TAP_EVERY, metres)
    if (this.walked < TAP_EVERY) return
    this.walked -= TAP_EVERY
    const isHurried = invigilator.speed > HURRIED_SPEED
    const pitch = GAIT[this.taps++ % GAIT.length]
    this.engine.play('caneTap', { ...spotAbove(invigilator, 0), gain: isHurried ? 1.2 : 0.9, rate: isHurried ? 1.12 * pitch : pitch, occluded })
    this.engine.play('hardStep', { ...spotAbove(invigilator, 0), gain: isHurried ? 0.7 : 0.25, rate: 1.2, occluded })
  }
}

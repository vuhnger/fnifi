import { cyclic, drift, echo, filter, finish, finishLoop, hum, type Mode, puff, type Recipe, shape, strike, tape, whiteNoise } from '../engine/dsp.ts'
import { createRng } from '../../../shared/common/rng.ts'
import type { MicrowaveView } from '../../../shared/game/state.ts'
import { MICROWAVE } from '../../../shared/map/building.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'

const kitchen = [[0.013, 0.22], [0.029, 0.16], [0.057, 0.08]] as const

export const microwaveHum: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 620, { q: 0.7, loop: true })
  const wobble = drift(rng, seconds, 3)
  shape(out, rate, (t) => 0.22 + wobble(t) * 0.03)
  hum(out, rate, cyclic(100, seconds), [0.2, 0.13, 0.09, 0.06, 0.02, 0.03])
  hum(out, rate, cyclic(101.3, seconds), [0.07, 0.05])
  return finishLoop(out, rate, 0.6)
}

export const microwaveDoor: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.7)
  strike(out, rate, 0.01, 0.5, [[340, 0.03, 1], [1250, 0.014, 0.6], [2900, 0.008, 0.4]])
  strike(out, rate, 0.3, 0.9, [[150, 0.06, 1], [420, 0.04, 0.7], [1700, 0.012, 0.5]])
  puff(out, rate, rng, 0.3, 0.02, 0.4, 1800)
  return finish(echo(out, rate, kitchen), rate, 0.7)
}

export const microwavePing: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.4)
  const bell: Mode[] = [[2093, 0.6, 1], [2098, 0.5, 0.4], [4310, 0.24, 0.4], [6870, 0.1, 0.25]]
  strike(out, rate, 0.004, 0.9, bell)
  puff(out, rate, rng, 0.004, 0.006, 0.3, 3200)
  return finish(echo(out, rate, kitchen), rate, 0.7)
}

export class MicrowaveSounds {
  private readonly engine: AudioEngine
  private hum: LoopHandle | null = null

  constructor(engine: AudioEngine) {
    this.engine = engine
  }

  update({ stage }: MicrowaveView, powered: boolean, listener: Listener) {
    if (stage !== 'running' || !powered) return this.end()
    this.hum ??= this.engine.loop('microwaveHum', { ...spotAbove(MICROWAVE, 1.1), gain: 0.8 })
    this.hum?.occlude(occlusionBetween(listener, MICROWAVE))
  }

  end() {
    this.hum?.stop(0.08)
    this.hum = null
  }
}

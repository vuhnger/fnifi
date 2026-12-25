import { hotTub } from '../../../shared/map/furniture/furniture.ts'
import { distance } from '../../../shared/common/math.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import { cyclic, drift, filter, finishLoop, hum, mix, type Recipe, strike, whiteNoise } from '../engine/dsp.ts'

const REACH = 22

export const bubbling: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 7
  const surge = drift(rng, seconds, 5)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 260 + surge(t) * 90, { loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', 1900, { q: 0.8, loop: true }), 0.09)
  hum(out, rate, cyclic(98, seconds), [0.05, 0.04, 0.02])
  for (let bubble = 0; bubble < 420; bubble++) {
    const size = rng()
    strike(out, rate, rng() * seconds, between(rng, 0.05, 0.3) * (0.4 + size), [[1500 - size * 1230, 0.012 + size * 0.05, 1]], true)
  }
  return finishLoop(out, rate, 0.7)
}

export class Bubbling {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private loop: LoopHandle | null = null

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update(listener: Listener) {
    if (Math.abs(listener.floor - hotTub.floor) > 1 || distance(listener, hotTub) > REACH) return this.end()
    this.loop ??= this.engine.loop('bubbling', spotAbove(hotTub, 0.8))
    this.loop.occlude(occlusionBetween(listener, hotTub))
  }

  end() {
    this.loop?.stop(0.6)
    this.loop = null
  }
}

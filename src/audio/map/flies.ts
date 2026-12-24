import { BLISS_DOOR } from '../../../shared/monster/stench.ts'
import { distance } from '../../../shared/common/math.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import { cyclic, drift, filter, finishLoop, hum, mix, type Recipe, shape, swell, tape, whiteNoise } from '../engine/dsp.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'

const REACH = 18
const PASSES = 15
const SWARM = { ...BLISS_DOOR, z: BLISS_DOOR.z - 1.2 }

export const flies: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 8
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 240, { q: 1.4, loop: true })
  const stir = drift(rng, seconds, 4)
  shape(out, rate, (t) => 0.1 + stir(t) * 0.04)
  hum(out, rate, cyclic(168, seconds), [0.05, 0.04, 0.03, 0.02])
  hum(out, rate, cyclic(181, seconds), [0.04, 0.03, 0.03])
  for (let pass = 0; pass < PASSES; pass++) {
    const length = between(rng, 0.7, 2.6)
    const pitch = between(rng, 150, 235)
    const nearest = between(rng, 0.25, 0.75) * length
    const weave = drift(rng, length, 5)
    const fly = hum(tape(rate, length), rate, (t) => pitch * (1.05 - 0.1 * (t / length) + weave(t) * 0.05), [0.5, 0.42, 0.34, 0.26, 0.2, 0.14, 0.1])
    shape(fly, rate, (t) => swell(t, 0, nearest, length) ** 2 * (0.8 + weave(t) * 0.2))
    mix(out, fly, between(rng, 0.25, 0.9), Math.floor(rng() * seconds * rate), true)
  }
  return finishLoop(out, rate, 0.7)
}

export class Flies {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private loop: LoopHandle | null = null

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update(listener: Listener, stench: number) {
    if (listener.floor !== SWARM.floor || distance(listener, SWARM) > REACH) return this.end()
    this.loop ??= this.engine.loop('flies', spotAbove(SWARM, 1.7))
    this.loop.occlude(occlusionBetween(listener, SWARM))
    this.loop.gain(0.7 + stench * 0.8, 0.3)
    this.loop.rate(1 + stench * 0.12)
  }

  end() {
    this.loop?.stop(0.6)
    this.loop = null
  }
}

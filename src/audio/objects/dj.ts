import { BEAT_SECONDS, DJ, tweakAt } from '../../../shared/objects/dj.ts'
import { distance } from '../../../shared/common/math.ts'
import { createRng } from '../../../shared/common/rng.ts'
import { filter, finishLoop, hum, puff, type Recipe, saturate, shape, strike, tape } from '../engine/dsp.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'

const REACH = 24
const BEATS = 4
const BASS = [41.2, 41.2, 49, 38.9]

export const djSet: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = BEATS * BEAT_SECONDS
  const out = tape(rate, seconds)
  hum(out, rate, (t) => BASS[Math.floor((t / seconds) * BASS.length) % BASS.length]!, [0.5, 0.3, 0.16, 0.06])
  shape(out, rate, (t) => 0.5 * Math.min(1, ((t / BEAT_SECONDS) % 1) * 2.2) * Math.min(1, (1 - ((t / BEAT_SECONDS) % 1)) * 12))
  for (let beat = 0; beat < BEATS; beat++) {
    const start = beat * BEAT_SECONDS
    strike(out, rate, start, 1, [[52, 0.09, 1], [88, 0.03, 0.7], [190, 0.008, 0.4]], true)
    puff(out, rate, rng, start + BEAT_SECONDS / 2, 0.05, 0.3, 5200, 1, true)
    if (beat % 2) puff(out, rate, rng, start, 0.12, 0.35, 1500, 0.8, true)
  }
  return finishLoop(filter(saturate(out, 1.6), rate, 'low', 2600, { loop: true }), rate, 0.7)
}

export class DjSounds {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private loop: LoopHandle | null = null

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update(elapsed: number, isPowered: boolean, listener: Listener) {
    if (!isPowered || Math.abs(listener.floor - DJ.floor) > 1 || distance(listener, DJ) > REACH) return this.end()
    this.loop ??= this.engine.loop('djSet', spotAbove(DJ, 1.6))
    this.loop.occlude(occlusionBetween(listener, DJ))
    this.loop.rate(1 - tweakAt(elapsed) * (0.35 + 0.25 * Math.sign(Math.sin(elapsed * 41))))
  }

  end() {
    this.loop?.stop(0.15)
    this.loop = null
  }
}

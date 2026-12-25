import { distance } from '../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../shared/common/rng.ts'
import type { WatchmanView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

const STRIDE = 0.78
const BRISK_SPEED = 2.5
const STEPS_PER_JANGLE = 3
const BELT_HEIGHT = 1
const MOUTH_HEIGHT = 1.6
const COUNT_EVERY = [7, 15] as const
const NUMBERS_PER_COUNT = 4
const NUMBER_EVERY = 0.45

export class WatchmanSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private previous: WatchmanView | null = null
  private walked = 0
  private steps = 0
  private untilNumber = 3
  private numbers = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, watchman: WatchmanView | null, listener: Listener) {
    if (watchman) {
      const occluded = occlusionBetween(listener, watchman)
      const say = (name: OneShotName, height: number, gain: number, rate = 1) => this.engine.play(name, { ...spotAbove(watchman, height), gain, rate, occluded })
      this.walk(watchman, say)
      this.count(dt, watchman, say)
      if (this.previous?.state !== watchman.state && ['approach', 'lock'].includes(watchman.state)) say('keys', BELT_HEIGHT, 1.2, 0.9)
    }
    this.previous = watchman
  }

  private walk(watchman: WatchmanView, say: (name: OneShotName, height: number, gain: number, rate?: number) => void) {
    if (this.previous?.floor !== watchman.floor) return
    const isBrisk = watchman.speed > BRISK_SPEED
    this.walked += Math.min(STRIDE, distance(watchman, this.previous))
    if (this.walked < STRIDE) return
    this.walked -= STRIDE
    say('hardStep', 0, isBrisk ? 0.9 : 0.45, 0.82)
    if (isBrisk || ++this.steps % STEPS_PER_JANGLE === 0) say('keys', BELT_HEIGHT, isBrisk ? 0.7 : 0.4, between(this.rng, 0.92, 1.08))
  }

  private count(dt: number, watchman: WatchmanView, say: (name: OneShotName, height: number, gain: number, rate?: number) => void) {
    if (watchman.state !== 'round' || (this.untilNumber -= dt) > 0) return
    this.untilNumber = ++this.numbers % NUMBERS_PER_COUNT === 0 ? between(this.rng, ...COUNT_EVERY) : NUMBER_EVERY
    say('counting', MOUTH_HEIGHT, 0.8, between(this.rng, 0.86, 1.08))
  }
}

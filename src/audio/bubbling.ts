import { hotTub } from '../../shared/furniture.ts'
import { distance } from '../../shared/math.ts'
import type { AudioEngine, LoopHandle } from './engine.ts'
import { type Listener, occlusionBetween, spotAbove } from './places.ts'

const REACH = 22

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

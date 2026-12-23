import type { AudioEngine, SoundOptions } from './engine.ts'
import type { OneShotName } from './synth.ts'

type Shot = { name: OneShotName; options: SoundOptions; wait: number }

export class ShotQueue {
  private readonly engine: Pick<AudioEngine, 'play'>
  private waiting: Shot[] = []

  constructor(engine: Pick<AudioEngine, 'play'>) {
    this.engine = engine
  }

  add(name: OneShotName, options: SoundOptions, wait = 0) {
    if (wait > 0) this.waiting.push({ name, options, wait })
    else this.engine.play(name, options)
  }

  tick(dt: number) {
    if (this.waiting.length === 0) return
    for (const shot of this.waiting) if ((shot.wait -= dt) <= 0) this.engine.play(shot.name, shot.options)
    this.waiting = this.waiting.filter(({ wait }) => wait > 0)
  }

  clear() {
    this.waiting = []
  }
}

import { shuffled } from '../../../shared/common/rng.ts'
import type { OneShotName } from '../../audio/engine/synth.ts'
import { type DeathName, deathNames } from '../../render/monster/deaths/deaths.ts'

type DeathSounds = { before?: OneShotName; scream: OneShotName }

export const deathSounds: Record<DeathName, DeathSounds> = {
  lunge: { scream: 'scream' },
  drag: { before: 'drag', scream: 'fallingScream' },
  jaw: { before: 'wetClicks', scream: 'bellow' },
  kneel: { before: 'inhaledSpeech', scream: 'chokedScream' },
  hand: { scream: 'shriek' },
  behind: { before: 'whisper', scream: 'inhaledScream' },
  blackout: { before: 'powerDown', scream: 'shriek' },
  ceiling: { before: 'scuttle', scream: 'inhaledScream' },
  crowd: { scream: 'manyScreams' },
  stillness: { scream: 'scream' },
  backwards: { before: 'springSnap', scream: 'chokedScream' },
  scuttle: { before: 'crawl', scream: 'bellow' },
}

export class DeathDeck {
  private readonly rng: () => number
  private waiting: DeathName[] = []
  private last: DeathName | null = null

  constructor(rng: () => number) {
    this.rng = rng
  }

  draw(): DeathName {
    if (!this.waiting.length) {
      this.waiting = shuffled(this.rng, deathNames)
      if (this.waiting.at(-1) === this.last) this.waiting.reverse()
    }
    this.last = this.waiting.pop()!
    return this.last
  }
}

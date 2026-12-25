import { HUSH_AT, SEIZED_AT } from '../../render/monster/deaths/hushing.ts'
import { HUSH_RATE } from '../../audio/monster/invigilator.ts'
import { shuffled } from '../../../shared/common/rng.ts'
import type { OneShotName } from '../../audio/engine/synth.ts'
import { type DeathName, deathNames } from '../../render/monster/deaths/deaths.ts'
import { CUT, DARK_AT, FALL_SECONDS, PULL, STRIKES, STROKES, WASH } from '../../render/monster/deaths/surgeryTimes.ts'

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

type TimedSound = readonly [name: OneShotName, wait: number, gain: number, rate: number]

export const hushingSounds: readonly TimedSound[] = [
  ['caneTap', 0, 0.9, 0.85],
  ['sniff', 0.1, 0.5, 1],
  ['hush', HUSH_AT + 0.1, 1.2, HUSH_RATE],
  ['stingerDrop', SEIZED_AT, 1.1, 1],
  ['inhaledScream', SEIZED_AT, 1.1, 1.1],
]

export const surgerySounds: readonly TimedSound[] = [
  ['stingerDrop', 0, 0.9, 1],
  ['bookDrop', FALL_SECONDS - 0.08, 1, 0.55],
  ['heartbeat', 1.3, 0.8, 0.9],
  ['heartbeat', 2.2, 1, 1.05],
  ...STRIKES.map((at, index) => ['stab', at - 0.01, 1, 0.92 + (index % 3) * 0.07] as const),
  ...STRIKES.map((at, index) => ['bookDrop', at, 0.8, 0.5 + (index % 4) * 0.04] as const),
  ['heartbeat', STRIKES[STRIKES.length - 1] + 0.4, 0.7, 0.8],
  ['heartbeat', WASH.from + 0.1, 0.6, 0.7],
  ['tapRun', WASH.from, 0.9, 0.9],
  ...STROKES.map(({ from }) => ['wetClicks', from, 0.35, 1.2] as const),
  ['tearing', CUT.from, 1, 0.95],
  ['wetClicks', CUT.to - 0.2, 0.8, 0.8],
  ['wetClicks', PULL.from + 0.3, 1, 0.65],
  ['stingerDrop', DARK_AT, 0.7, 0.8],
]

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

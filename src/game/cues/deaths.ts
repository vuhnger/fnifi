import { AMPUTATED_AT, FIT, KICK, LIFT, SAWING, SCREWS, SEVERED_AT, SHOW, TOSS } from '../../render/monster/deaths/amputationTimes.ts'
import { BITE_AT, BITES, GROUND_AT, NIGHT, START_AT, SWALLOW } from '../../render/monster/deaths/grindingTimes.ts'
import { STAMP_AT } from '../../render/monster/deaths/gradingTimes.ts'
import { FALLEN_AT, TUGS, WAKE_AT } from '../../render/monster/deaths/haulTimes.ts'
import { BARE, FEEDING, OVER_AT, THROWN_AT } from '../../render/monster/deaths/devouringTimes.ts'
import type { OperationName } from '../../render/monster/deaths/operations.ts'
import { FLOORED_AT } from '../../render/monster/deaths/blast.ts'
import { STRUCK_AT } from '../../render/monster/deaths/drowning.ts'
import { TOUCHED_AT, TURNED_AT } from '../../render/monster/deaths/freezing.ts'
import { shuffled } from '../../../shared/common/rng.ts'
import type { OneShotName } from '../../audio/engine/synth.ts'
import { type DeathName, deathNames } from '../../render/monster/deaths/deaths.ts'
import { CUT, DARK_AT, FALL_SECONDS, PULL, STRIKES, STROKES, WASH } from '../../render/monster/deaths/surgeryTimes.ts'

const GRIND_SECONDS = 0.8
const GRINDS = 10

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

export type TimedSound = readonly [name: OneShotName, wait: number, gain: number, rate: number]

export const freezingSounds: readonly TimedSound[] = [
  ['teethChatter', 0, 1, 0.8],
  ['snowStep', TOUCHED_AT, 0.9, 0.8],
  ['longBreath', TOUCHED_AT + 0.1, 1, 0.9],
  ['stingerDrop', TURNED_AT, 1.1, 0.9],
  ['inhaledScream', TURNED_AT, 1.1, 0.8],
  ['jointCrack', TURNED_AT + 0.7, 1, 0.6],
  ['teethChatter', TURNED_AT + 0.9, 1.2, 0.65],
]

export const drowningSounds: readonly TimedSound[] = [
  ['stingerDrop', 0, 1, 0.7],
  ['longBreath', 0.15, 1, 0.6],
  ['giantScream', STRUCK_AT, 1.2, 0.55],
  ['chokedScream', STRUCK_AT + 0.05, 1.1, 0.8],
  ['exhale', STRUCK_AT + 0.1, 1.3, 0.8],
  ['gurgle', STRUCK_AT + 0.5, 1.2, 0.7],
  ['heartbeat', STRUCK_AT + 1, 1, 0.7],
]

export const devouringSounds: readonly TimedSound[] = [
  ['stingerDrop', 0, 1, 1],
  ['bookDrop', THROWN_AT - 0.06, 1, 0.55],
  ['scuttle', THROWN_AT, 1, 0.9],
  ['inhaledScream', 0.7, 1, 1.05],
  ['wetClicks', BARE.from, 1.1, 0.8],
  ['jointCrack', OVER_AT + 0.2, 0.9, 0.8],
  ...FEEDING.map((at, index) => ['stab', at - 0.02, 1, 0.8 + (index % 3) * 0.08] as const),
  ...FEEDING.filter((_, index) => index % 2 === 0).map((at) => ['feast', at + 0.05, 1.1, 1.05] as const),
  ['agony', FEEDING[0] + 0.05, 1.2, 1.05],
  ['tearing', FEEDING[2], 0.8, 0.95],
  ['chokedScream', FEEDING[3], 1, 0.9],
]

export const gradingSounds: readonly TimedSound[] = [
  ['stingerCluster', 0, 1, 0.9],
  ['jointCrack', 0.55, 0.8, 0.7],
  ['inhaledSpeech', 0.95, 0.9, 0.65],
  ['chalkScreech', STAMP_AT - 0.35, 1.2, 1.1],
  ['stab', STAMP_AT + 0.02, 1.2, 0.85],
  ['agony', STAMP_AT + 0.08, 1.1, 1],
]

export const blastSounds: readonly TimedSound[] = [
  ['bookDrop', FLOORED_AT - 0.08, 0.8, 0.55],
  ['microwavePing', 0.15, 0.3, 2.5],
  ['microwavePing', 1, 0.22, 2.52],
  ['heartbeat', 1.2, 0.8, 0.85],
  ['microwavePing', 1.8, 0.14, 2.5],
  ['heartbeat', 2.1, 0.7, 0.75],
]

const surgerySounds: readonly TimedSound[] = [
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

const haulSounds: readonly TimedSound[] = [
  ['stingerDrop', 0, 0.9, 1],
  ['bookDrop', FALLEN_AT, 1, 0.55],
  ...TUGS.map((at) => ['haul', at, 1, 0.9] as const),
  ['agony', TUGS[0] + 0.1, 1, 1],
  ['agony', TUGS[2], 1, 0.96],
  ['breaker', WAKE_AT, 0.7, 0.8],
  ['inhaledScream', WAKE_AT + 0.2, 0.9, 1.1],
]

const amputationSounds: readonly TimedSound[] = [
  ...haulSounds,
  ['heartbeat', 4.2, 0.8, 0.9],
  ['instruments', SHOW.from - 0.3, 0.9, 0.9],
  ['agony', SHOW.from + 0.2, 1.1, 1.05],
  ['heartbeat', SHOW.to, 1, 1.1],
  ...SAWING.map((at, index) => ['boneSaw', at, 1, 0.85 + index * 0.025] as const),
  ...SAWING.filter((_, index) => index % 3 === 1).map((at) => ['wetClicks', at, 0.6, 0.8] as const),
  ...SAWING.filter((_, index) => index % 3 === 0).map((at, index) => ['agony', at + 0.12, 1.2, 1 + index * 0.03] as const),
  ['agony', SEVERED_AT + 0.05, 1.3, 1.06],
  ['agony', TOSS.from - 0.1, 1, 0.94],
  ['agony', FIT.to, 1.2, 1.04],
  ['agony', SCREWS[3], 1, 0.98],
  ['jointCrack', SEVERED_AT - 0.06, 1.2, 0.7],
  ['tearing', SEVERED_AT, 0.9, 1.1],
  ['wetClicks', LIFT.from + 0.2, 0.8, 0.7],
  ['bookDrop', TOSS.to, 1, 0.6],
  ['heartbeat', FIT.from, 0.7, 0.8],
  ['stab', FIT.to - 0.05, 0.9, 0.7],
  ['knock', FIT.to, 1, 0.7],
  ...SCREWS.map((at, index) => ['ratchet', at, 0.6, 1.5 + index * 0.1] as const),
  ['knock', KICK.to, 1.1, 0.8],
  ['stingerDrop', AMPUTATED_AT, 0.7, 0.8],
]

const grindingSounds: readonly TimedSound[] = [
  ...haulSounds,
  ['breaker', START_AT, 1, 0.7],
  ['sawStart', START_AT, 0.8, 0.5],
  ...Array.from({ length: GRINDS }, (_, index) => ['grinding', BITE_AT + index * GRIND_SECONDS, 1, 0.94 + ((index * 2) % 5) * 0.03] as const),
  ...[0.1, 1.9, 4.4, 6.6].map((wait) => ['jointCrack', BITE_AT + wait, 1.1, 0.65] as const),
  ['tearing', BITE_AT + 3, 0.8, 0.8],
  ...[0.1, 1.6, 3.2, 4.7, 6].map((wait, index) => ['agony', BITE_AT + wait, 1.2, 1 + index * 0.02] as const),
  ['chokedScream', SWALLOW.to - 1.2, 1, 1.05],
  ['powerDown', NIGHT.from, 0.7, 0.8],
  ['heartbeat', NIGHT.to, 0.8, 0.7],
  ...BITES.flatMap((at) => [['feast', at - 1, 0.35, 0.75], ['feast', at + 0.05, 1.1, 1]] as const),
  ['stingerDrop', GROUND_AT, 0.7, 0.8],
]

export const operationSounds: Record<OperationName, readonly TimedSound[]> = { surgery: surgerySounds, amputation: amputationSounds, grinding: grindingSounds }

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

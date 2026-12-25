import { between, createRng, type Rng } from '../../../shared/common/rng.ts'

type Beat = { force: number; pitch: number }
type Sway = { drift: number; jitter: number; force: number; pitch: number; stumble: number }

const CALM: Sway = { drift: 0.01, jitter: 0.03, force: 0.06, pitch: 0.02, stumble: 0 }
const CHASED: Sway = { drift: 0.05, jitter: 0.07, force: 0.16, pitch: 0.07, stumble: 0.12 }
const PACE_MEMORY = 0.8
const EARLY = 0.66
const WEAK = 0.75
const HARD = 1.25

export class Rhythm {
  private readonly rng: Rng
  private passed = 0
  private wait = 1
  private pace = 0
  private step: 'even' | 'early' | 'late' = 'even'

  constructor(seed: number) {
    this.rng = createRng(seed)
  }

  advance(beats: number, isChased: boolean): Beat | null {
    this.passed += beats
    if (this.passed < this.wait) return null
    this.passed = Math.min(this.passed - this.wait, 0.5)
    const sway = isChased ? CHASED : CALM
    const beat = this.strike(sway)
    this.plan(sway)
    return beat
  }

  private strike({ force, pitch }: Sway): Beat {
    const weight = { even: 1, early: WEAK, late: HARD }[this.step]
    return { force: weight * this.around(force), pitch: this.around(pitch) }
  }

  private plan({ drift, jitter, stumble }: Sway) {
    this.pace = this.pace * PACE_MEMORY + between(this.rng, -drift, drift)
    this.step = this.step === 'early' ? 'late' : this.rng() < stumble ? 'early' : 'even'
    const length = { even: 1, early: EARLY, late: 2 - EARLY }[this.step]
    this.wait = length * (1 + this.pace) * this.around(jitter)
  }

  private around(spread: number) {
    return between(this.rng, 1 - spread, 1 + spread)
  }
}

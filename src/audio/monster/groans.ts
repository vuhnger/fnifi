import { getWrongness } from '../../../shared/oddities/distortion.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import type { AudioEngine } from '../engine/engine.ts'

const SLOWEST_SECONDS = 130
const FASTEST_SECONDS = 45
const GROAN_SECONDS = 6
const SEED = 8411

function groanAt(night: number, elapsed: number) {
  const wrongness = getWrongness(night)
  if (wrongness === 0) return null
  const period = SLOWEST_SECONDS + (FASTEST_SECONDS - SLOWEST_SECONDS) * Math.min(1, wrongness)
  const slot = Math.floor(elapsed / period)
  const rng = createRng(SEED + night * 1000 + slot)
  const age = elapsed - slot * period - between(rng, 0.2 * period, period - GROAN_SECONDS)
  return age >= 0 && age < GROAN_SECONDS ? { age, wrongness, side: rng() < 0.5 ? -1 : 1 } : null
}

export function swellAt(night: number, elapsed: number) {
  const groan = groanAt(night, elapsed)
  return groan ? groan.side * Math.sin((groan.age / GROAN_SECONDS) * Math.PI) ** 2 * Math.sin(groan.age * 2.1) : 0
}

export class Groans {
  private readonly engine: Pick<AudioEngine, 'play'>
  private isGroaning = false

  constructor(engine: Pick<AudioEngine, 'play'>) {
    this.engine = engine
  }

  update(night: number, elapsed: number) {
    const groan = groanAt(night, elapsed)
    if (groan && !this.isGroaning) {
      this.engine.play('drag', { gain: 0.35 + groan.wrongness * 0.45, rate: 0.34 })
      this.engine.play('doorCreak', { gain: 0.2 + groan.wrongness * 0.3, rate: 0.4 })
    }
    this.isGroaning = groan !== null
  }
}

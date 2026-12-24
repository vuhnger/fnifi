import type { OddityEvent } from './oddity.ts'
import { LOOK_EVERY, type Surroundings } from './oddityBehaviours.ts'
import { type Rng, createRng } from '../common/rng.ts'

export abstract class Apparition {
  protected readonly rng: Rng
  protected readonly world: Surroundings
  protected readonly emit: (event: OddityEvent) => void
  private untilLook = 0

  constructor(seed: number, world: Surroundings, emit: (event: OddityEvent) => void) {
    this.rng = createRng(seed)
    this.world = world
    this.emit = emit
  }

  protected isLookDue(dt: number) {
    this.untilLook -= dt
    if (this.untilLook > 0) return false
    this.untilLook += LOOK_EVERY
    return true
  }
}

import { clamp } from '../../../shared/common/math.ts'
import type { PlayerView } from '../../../shared/game/state.ts'

export class HoldMeter {
  private shown = 0
  private heard = 0

  update(hold: Pick<NonNullable<PlayerView['hold']>, 'progress' | 'pace'> | null, dt: number) {
    const heard = hold?.progress ?? 0
    const hasRestarted = !hold || heard < this.heard
    this.shown = hasRestarted ? heard : clamp(this.shown + hold.pace * dt, heard, 1)
    this.heard = heard
    return this.shown
  }
}

import type { Rng } from '../common/rng.ts'
import { LOTTERY } from '../game/rules.ts'
import type { Snapshot } from '../game/state.ts'

export const isLotteryOpen = ({ deposited, quota }: Pick<Snapshot, 'deposited' | 'quota'>) => deposited < quota

export class Lottery {
  readonly prize: number
  private readonly rng: Rng
  private losses = 0

  constructor(rng: Rng, prize: number) {
    this.rng = rng
    this.prize = prize
  }

  draw() {
    const isWin = this.rng() * this.prize < 1 || this.losses + 1 >= this.prize * LOTTERY.longestRun
    this.losses = isWin ? 0 : this.losses + 1
    return isWin ? this.prize : 0
  }
}

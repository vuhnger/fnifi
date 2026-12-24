import type { GadgetKind } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'

export class Charges {
  private readonly kind: GadgetKind
  private readonly plan: { uses: number; seconds: number }
  private readonly carried = new Map<string, { left: number; wait: number }>()

  constructor(kind: GadgetKind, plan: { uses: number; seconds: number }) {
    this.kind = kind
    this.plan = plan
  }

  reset() {
    this.carried.clear()
  }

  update(dt: number) {
    for (const charge of this.carried.values()) charge.wait -= dt
  }

  spend(player: Player): number | null {
    const { uses, seconds } = this.plan
    const charge = this.carried.get(player.id) ?? { left: uses, wait: 0 }
    if (!player.bag.includes(this.kind) || charge.wait > 0) return null
    const left = charge.left - 1
    if (left > 0) this.carried.set(player.id, { left, wait: seconds })
    else {
      this.carried.delete(player.id)
      player.bag = player.bag.filter((kind) => kind !== this.kind)
    }
    return left
  }
}

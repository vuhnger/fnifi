import { type Rng, pick } from '../common/rng.ts'
import { type Shout, lures } from './shouts.ts'

export class Voices {
  private readonly recorded = new Map<string, Set<Shout>>()

  learn(player: string, call: Shout) {
    this.recorded.set(player, (this.recorded.get(player) ?? new Set()).add(call))
  }

  forget(player: string) {
    this.recorded.delete(player)
  }

  has(player: string) {
    return this.recorded.has(player)
  }

  borrow(rng: Rng, players: readonly string[]) {
    const known = players.filter((player) => this.has(player))
    const player = pick(rng, known.length > 0 ? known : players)
    return { player, call: pick<Shout>(rng, [...(this.recorded.get(player) ?? lures)]) }
  }
}

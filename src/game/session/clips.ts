import type { Lure } from '../../../shared/player/shouts.ts'

export class Clips {
  private readonly latest = new Map<string, string>()

  keep(player: string, call: Lure, clip: string) {
    this.latest.set(`${player} ${call}`, clip)
  }

  find(player: string, call: Lure) {
    return this.latest.get(`${player} ${call}`) ?? null
  }
}

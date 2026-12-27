import { nightOn } from '../game/nights.ts'
import { TURNS } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'

type Hunter = 'monster' | 'surgeon'
type Claim = { by: Hunter; left: number }

const others: Record<Hunter, Hunter> = { monster: 'surgeon', surgeon: 'monster' }

export class Turns {
  private readonly claims = new Map<string, Claim>()
  private readonly sim: Simulation
  private truce = 0

  constructor(sim: Simulation) {
    this.sim = sim
  }

  get isShared() {
    return nightOn(this.sim.night).kind === 'both'
  }

  reset() {
    this.claims.clear()
    this.truce = 0
  }

  rest() {
    if (this.isShared) this.truce = TURNS.truceSeconds[this.sim.players.size - 1]
  }

  allows(hunter: Hunter, { id, held }: Player) {
    if (!this.isShared) return true
    if (this.truce > 0 || (held && hunter === 'monster') || this.sim[others[hunter]].prey === id) return false
    const claim = this.claims.get(id)
    return !claim || claim.by === hunter || claim.left <= 0
  }

  update(dt: number) {
    if (!this.isShared) return
    if (this.sim.standing().length > 0) this.truce = Math.max(0, this.truce - dt)
    for (const claim of this.claims.values()) claim.left -= dt
    for (const by of ['monster', 'surgeon'] as const) this.claim(by, this.sim[by].prey)
  }

  private get isSolo() {
    return this.sim.players.size === 1
  }

  private claim(by: Hunter, player: string | null) {
    if (player) this.claims.set(player, { by, left: this.isSolo ? TURNS.restSeconds.alone : TURNS.restSeconds.together })
  }
}

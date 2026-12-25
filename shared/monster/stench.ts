import { DOORSTEP, isInBliss } from '../map/bliss.ts'
import { STENCH } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'

export const isSafe = ({ body, sheltered }: Player) => sheltered > 0 || isInBliss(body)
export const isCatchable = (player: Player) => player.status === 'active' && !isSafe(player)

export class Stench {
  private readonly coughs = new Map<string, number>()
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.coughs.clear()
  }

  update(dt: number) {
    for (const player of this.sim.players.values()) {
      if (player.status === 'away') continue
      if (isInBliss(player.body)) player.stench += dt / STENCH.fillSeconds
      else player.stench = Math.max(0, player.stench - dt / STENCH.clearSeconds)
      if (player.status !== 'active' || player.taken) continue
      if (player.stench >= 1) this.overcome(player)
      else this.irritate(player, dt)
    }
  }

  private overcome(player: Player) {
    player.stench = 1
    player.body = { ...DOORSTEP }
    this.sim.capture(player, 'fainted')
  }

  private irritate(player: Player, dt: number) {
    if (player.stench < STENCH.coughAt) return
    const left = (this.coughs.get(player.id) ?? 0) - dt
    this.coughs.set(player.id, left)
    if (left > 0) return
    const { first, last } = STENCH.coughSeconds
    const severity = (player.stench - STENCH.coughAt) / (1 - STENCH.coughAt)
    this.coughs.set(player.id, first + (last - first) * severity)
    this.sim.emit({ type: 'cough', player: player.id, ...player.body })
    this.sim.noise(player.body, STENCH.noise)
  }
}

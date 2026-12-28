import { PROWL } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'

export class Prowl {
  private readonly sim: Simulation
  private wait: number

  constructor(sim: Simulation, { alone, together }: { alone: number; together: number }) {
    this.sim = sim
    this.wait = sim.players.size === 1 ? alone : together
  }

  update(dt: number) {
    const { lecturer } = this.sim
    if (lecturer.isPresent) return
    this.wait -= dt
    if (this.wait <= 0 && lecturer.comeHunting(PROWL.seconds)) this.wait = PROWL.restSeconds
  }
}

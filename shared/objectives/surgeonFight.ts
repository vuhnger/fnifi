import { EscapeStage, Finale, Stage, TaskStage } from './finale.ts'
import { launchers } from './plays.ts'
import { DISARM_BOTTLES, SURGEON_ARRIVAL } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'

class DisarmStage extends Stage {
  private readonly weapons: number

  constructor(sim: Simulation) {
    super(sim)
    sim.setPower(true)
    this.weapons = sim.surgeon.rearm()
  }

  update() {
    const { surgeon } = this.sim
    this.sim.supplies.restock('bottle', DISARM_BOTTLES)
    this.isVulnerable = surgeon.isExposed
    this.progress = 1 - surgeon.armament / this.weapons
    return surgeon.armament === 0
  }
}

export function startSurgeonFight(sim: Simulation) {
  sim.setPower(false)
  sim.surgeon.scheduleReturn(SURGEON_ARRIVAL)
  return new Finale(sim, 'surgeon', [
    () => new TaskStage(sim, launchers.switches),
    () => new TaskStage(sim, launchers.call),
    () => new DisarmStage(sim),
    () => new EscapeStage(sim),
  ])
}

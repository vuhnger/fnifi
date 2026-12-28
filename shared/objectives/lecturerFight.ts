import { LECTURER_ARRIVAL } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import { Prowl } from '../monster/prowl.ts'
import { EscapeStage, Finale, TaskStage } from './finale.ts'
import { launchGrading } from './grading.ts'
import { launchers } from './plays.ts'

class DarkStage extends TaskStage {
  private readonly prowl: Prowl

  constructor(sim: Simulation) {
    super(sim, launchers.switches)
    this.prowl = new Prowl(sim, LECTURER_ARRIVAL.first)
    sim.setPower(false)
  }

  update(dt: number) {
    this.prowl.update(dt)
    return super.update(dt)
  }

  end() {
    super.end()
    this.sim.lecturer.leave()
  }
}

class ChasedStage extends EscapeStage {
  private readonly prowl: Prowl

  constructor(sim: Simulation) {
    super(sim)
    this.prowl = new Prowl(sim, LECTURER_ARRIVAL.last)
  }

  update(dt: number) {
    this.prowl.update(dt)
    return false
  }
}

export function startLecturerFight(sim: Simulation) {
  const plan = [() => new DarkStage(sim), () => new TaskStage(sim, launchGrading), () => new ChasedStage(sim)]
  return new Finale(sim, 'lecturer', plan.map((open) => () => {
    sim.giveSecondChances()
    return open()
  }))
}

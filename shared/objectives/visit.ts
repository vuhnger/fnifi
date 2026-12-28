import { pick } from '../common/rng.ts'
import { VISIT } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import type { VisitView } from '../game/state.ts'
import { gap } from '../map/world.ts'
import { startCrowdFight } from './crowdFight.ts'
import { Finale, Stage } from './finale.ts'
import { startToddlerFight } from './toddlerFight.ts'

const choices = [startToddlerFight, startCrowdFight]

class ChooseStage extends Stage {
  private leaning = 0
  private left = VISIT.patience

  constructor(sim: Simulation) {
    super(sim)
    sim.setPower(true)
  }

  update(dt: number) {
    const voters = this.sim.standing().length
    if (voters > 0) this.countVotes(dt, voters)
    return false
  }

  private countVotes(dt: number, voters: number) {
    const stands = this.stands()
    this.left -= dt
    const agreed = stands.findIndex((players) => players.length === voters)
    if (agreed !== this.leaning) this.progress = 0
    if (agreed >= 0) this.progress = Math.min(1, this.progress + dt / VISIT.seconds)
    this.leaning = agreed
    if (this.progress === 1) this.choose(agreed)
    else if (this.left <= 0) this.choose(this.favourite(stands))
  }

  private stands() {
    const standing = this.sim.standing()
    return VISIT.spots.map((spot) => standing.filter(({ body }) => gap(body, spot) < VISIT.reach).map(({ id }) => id))
  }

  private favourite(stands: readonly string[][]) {
    const most = Math.max(...stands.map(({ length }) => length))
    return pick(this.sim.objectives.setting().rng, stands.flatMap(({ length }, index) => (length === most ? [index] : [])))
  }

  private choose(choice: number) {
    this.sim.emit({ type: 'visit', choice })
    this.sim.finale = choices[choice](this.sim)
  }

  scene(): VisitView {
    return { kind: 'visit', stands: this.stands() }
  }
}

export const startVisit = (sim: Simulation) => new Finale(sim, 'visit', [() => new ChooseStage(sim)])

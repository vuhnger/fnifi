import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import { RAID } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import type { MonsterState } from '../game/state.ts'
import { findEntrance, findPrey } from './entrances.ts'
import type { Form } from './forms.ts'

const RAID_FORMS: readonly Form[] = ['man', 'spider', 'giant']
const LEAVING: readonly MonsterState[] = ['patrol', 'idle', 'retreat']

export class Raids {
  private form: Form = 'man'
  private wait = 0
  private late = 0
  private readonly sim: Simulation
  private readonly rng: Rng
  private readonly hiddenSeconds: readonly [number, number]

  constructor(sim: Simulation, hiddenSeconds: readonly [number, number]) {
    this.sim = sim
    this.rng = sim.objectives.setting().rng
    this.hiddenSeconds = hiddenSeconds
  }

  update(dt: number) {
    const { monster } = this.sim
    this.wait -= dt
    if (monster.state === 'absent') this.lurk()
    else if (LEAVING.includes(monster.state) && !this.hide() && monster.state === 'retreat' && this.wait <= 0) this.flee()
  }

  hide() {
    const isHidden = this.sim.monster.hide()
    if (isHidden) {
      this.wait = between(this.rng, ...this.hiddenSeconds)
      this.late = 0
    }
    return isHidden
  }

  flee() {
    this.wait = RAID.restSeconds
    this.sim.monster.slipAway(false)
    this.hide()
  }

  end() {
    const { monster } = this.sim
    monster.keepForm(null)
    if (monster.state === 'absent') monster.summon()
  }

  private lurk() {
    if (this.wait > 0) return
    this.wait = RAID.retrySeconds
    this.late += RAID.retrySeconds
    const { monster } = this.sim
    const isDesperate = this.late > RAID.patienceSeconds
    const [target] = shuffled(this.rng, findPrey(this.sim))
    const entrance = target && findEntrance(this.sim, monster, this.rng, target)
    if (!entrance && !isDesperate) return
    this.change()
    if (entrance) monster.raid(entrance, target)
    else {
      monster.summon()
      if (target) monster.provoke()
    }
  }

  private change() {
    this.form = pick(this.rng, RAID_FORMS.filter((form) => form !== this.form))
    this.sim.monster.keepForm(this.form)
  }
}

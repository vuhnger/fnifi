import { clamp } from '../common/math.ts'
import type { Objective, Setting } from './objective.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { FinaleView, Foe, MonsterState, SceneView } from '../game/state.ts'
import type { Body } from '../map/world.ts'

const RELAUNCH_SECONDS = 2
const RESTLESS: readonly MonsterState[] = ['patrol', 'idle', 'search', 'investigate']

export const bySize = <T>(sizes: readonly T[], { players }: Simulation) => sizes[clamp(players.size, 1, sizes.length) - 1]

export abstract class Stage {
  progress = 0
  isVulnerable = false
  readonly opensExit: boolean = false
  protected readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  abstract update(dt: number): boolean

  hurt() {}

  hear(source: Body, radius: number): void
  hear() {}

  struggle(player: Player): void
  struggle() {}

  begin(player: Player, toy: number): void
  begin() {}

  wind(player: Player, toy: number): void
  wind() {}

  scene(): SceneView | null {
    return null
  }

  end() {}
}

export abstract class GoadStage extends Stage {
  private quiet = 0

  protected goad(dt: number, patience: number) {
    const { monster } = this.sim
    this.quiet = RESTLESS.includes(monster.state) ? this.quiet + dt : 0
    if (this.quiet < patience) return
    this.quiet = 0
    this.provoke()
  }

  protected provoke() {
    this.sim.monster.provoke()
  }
}

export class TaskStage extends Stage {
  private readonly launch: (setting: Setting) => Objective | null
  private wait = 0

  constructor(sim: Simulation, launch: (setting: Setting) => Objective | null) {
    super(sim)
    this.launch = launch
  }

  update(dt: number) {
    const { objectives } = this.sim
    this.progress = objectives.current?.completion ?? 0
    if (objectives.current) return objectives.advance(dt) === 'completed'
    this.wait -= dt
    if (this.wait > 0 || this.sim.standing().length === 0) return false
    this.wait = RELAUNCH_SECONDS
    const objective = this.launch(objectives.setting())
    if (objective) objectives.start(objective)
    return false
  }

  end() {
    this.sim.objectives.lapse()
  }
}

export class EscapeStage extends Stage {
  readonly opensExit = true

  constructor(sim: Simulation) {
    super(sim)
    sim.setPower(false)
    sim.surgeon.rearm()
  }

  update(dt: number): boolean
  update() {
    return false
  }
}

export class Finale {
  readonly foe: Foe
  private readonly sim: Simulation
  private readonly plan: (() => Stage)[]
  private index = 0
  private stage: Stage

  constructor(sim: Simulation, foe: Foe, plan: (() => Stage)[]) {
    this.sim = sim
    this.foe = foe
    this.plan = plan
    this.stage = this.open()
  }

  private open() {
    this.sim.emit({ type: 'stage', foe: this.foe, stage: this.index })
    return this.plan[this.index]()
  }

  next() {
    this.stage.end()
    this.index++
    this.stage = this.open()
  }

  update(dt: number) {
    if (this.stage.update(dt)) this.next()
  }

  hurt() {
    this.stage.hurt()
  }

  hear(source: Body, radius: number) {
    this.stage.hear(source, radius)
  }

  struggle(player: Player) {
    this.stage.struggle(player)
  }

  begin(player: Player, toy: number) {
    this.stage.begin(player, toy)
  }

  wind(player: Player, toy: number) {
    this.stage.wind(player, toy)
  }

  get opensExit() {
    return this.stage.opensExit
  }

  view(): FinaleView {
    return { foe: this.foe, stage: this.index, stages: this.plan.length, progress: this.stage.progress, vulnerable: this.stage.isVulnerable, scene: this.stage.scene() }
  }
}

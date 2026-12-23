import type { Objective } from './objective.ts'
import { launchers, planFor } from './plays.ts'
import { type Rng, between } from './rng.ts'
import { NIGHT_SECONDS } from './rules.ts'
import type { Simulation } from './simulation.ts'
import { cutPreparations } from './shutters.ts'
import { roomPreparations, roomsFor } from './sites.ts'
import type { GameEvent, ObjectiveKind, ObjectiveTally, ObjectiveView } from './state.ts'

const FIRST_CALM: [number, number] = [40, 55]
const CALM: [number, number] = [50, 75]
const PREPARE_EVERY = 0.4
const RETRY_SECONDS = 5
const LAUNCH_ATTEMPTS = 6
const DAWN_MARGIN = 25
const CREDIT_SHARE = 0.2
const FAILURE_NOISE = 30

type Ending = Exclude<Extract<GameEvent, { type: 'objective' }>['state'], 'started' | 'split'>

export class Objectives {
  current: Objective | null = null
  plan: ObjectiveKind[] = []
  tally: ObjectiveTally = { completed: 0, failed: 0, planned: 0 }
  private readonly sim: Simulation
  private readonly rng: Rng
  private calm = 0
  private attempts = 0
  private preparations: (() => void)[] = []
  private sincePrepared = 0
  private nextId = 1

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.current = null
    this.plan = planFor(this.rng, this.sim.night)
    this.tally = { completed: 0, failed: 0, planned: this.plan.length }
    this.calm = between(this.rng, ...FIRST_CALM)
    this.attempts = 0
    this.preparations = [...roomPreparations, ...(this.plan.includes('shutter') ? cutPreparations : [])]
    this.sincePrepared = 0
    roomsFor('safe', this.sim.night)
  }

  private prepare(dt: number) {
    this.sincePrepared += dt
    if (this.sincePrepared < PREPARE_EVERY) return
    this.sincePrepared = 0
    this.preparations.shift()?.()
  }

  update(dt: number) {
    this.prepare(dt)
    const met = this.sim.deposited >= this.sim.quota
    if (!this.current) {
      this.calm -= dt
      if (this.calm <= 0 && this.plan.length > 0 && !met) this.launch(this.plan[0])
      return
    }
    if (met) return this.finish(this.current, 'lapsed')
    this.current.update(dt)
    if (this.current.outcome) this.finish(this.current, this.current.outcome)
  }

  launch(kind: ObjectiveKind): boolean {
    const everyoneUp = [...this.sim.players.values()].every((player) => player.status !== 'downed')
    if (this.current || !everyoneUp || this.sim.standing().length === 0) return this.postpone()
    const objective = launchers[kind]({ sim: this.sim, rng: this.rng, id: this.nextId })
    if (!objective) return this.postpone()
    if (this.sim.elapsed + objective.reserve > NIGHT_SECONDS - DAWN_MARGIN) {
      objective.cleanup()
      this.plan.shift()
      return false
    }
    this.nextId++
    this.attempts = 0
    this.plan.shift()
    this.current = objective
    this.report(objective, 'started', 0)
    return true
  }

  private postpone() {
    this.calm = RETRY_SECONDS
    if (++this.attempts < LAUNCH_ATTEMPTS) return false
    this.attempts = 0
    this.plan.shift()
    return false
  }

  private finish(objective: Objective, state: Ending) {
    this.current = null
    this.calm = between(this.rng, ...CALM)
    objective.letGo()
    objective.cleanup()
    const credit = state === 'completed' ? Math.min(Math.ceil(this.sim.quota * CREDIT_SHARE), this.sim.quota - this.sim.deposited) : 0
    if (state === 'completed') this.tally.completed++
    if (state === 'failed') this.tally.failed++
    this.report(objective, state, credit)
    if (credit > 0) this.sim.credit(credit)
    if (state === 'failed') this.sim.monster.hear(objective.sites[0], FAILURE_NOISE)
  }

  private report(objective: Objective, state: Ending | 'started', credit: number) {
    this.sim.emit({ type: 'objective', id: objective.id, kind: objective.kind, state, credit })
  }

  view(viewer?: string): ObjectiveView | null {
    return this.current?.view(viewer) ?? null
  }
}

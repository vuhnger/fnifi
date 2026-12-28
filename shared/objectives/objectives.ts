import type { Objective, Setting } from './objective.ts'
import { certain, pickDestination, launchers, createPlan, required } from './plays.ts'
import { type Rng, between } from '../common/rng.ts'
import { FAILURE_NOISE, OBJECTIVE_TRUCE_SECONDS } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { cutPreparations } from './shutters.ts'
import { type Destination, prepareSites } from './sites.ts'
import type { Action, EventOf, PlannedKind, ObjectiveView } from '../game/state.ts'

export const FIRST_CALM: [number, number] = [40, 55]
const CALM: [number, number] = [50, 75]
const RETRY_SECONDS = 5
const LAUNCH_ATTEMPTS = 6

type ObjectiveAction = Extract<Action, { type: 'code' | 'relay' | 'reply' | 'lower' }>
type Ending = Exclude<EventOf<'objective'>['state'], 'started' | 'split'>

export const isForObjective = (action: Action): action is ObjectiveAction => ['code', 'relay', 'reply', 'lower'].includes(action.type)

function* prepare() {
  yield* prepareSites()
  for (const prepareCut of cutPreparations) yield prepareCut()
}

const preparation = prepare()

export const prepareObjectives = () => preparation.next().done === true

export class Objectives {
  current: Objective | null = null
  plan: PlannedKind[] = []
  destination: Destination | null = null
  tally = { completed: 0, failed: 0, planned: 0 }
  private readonly sim: Simulation
  private readonly rng: Rng
  private calm = 0
  private truce = 0
  private attempts = 0
  private nextId = 1

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.current = null
    this.plan = createPlan(this.rng, this.sim.night)
    this.destination = pickDestination(this.rng, this.sim.night)
    this.tally = { completed: 0, failed: 0, planned: this.plan.length }
    this.calm = between(this.rng, ...FIRST_CALM)
    this.truce = 0
    this.attempts = 0
  }

  get hasTruce() {
    return (this.truce > 0 && !this.sim.finale) || (this.current?.needsPeace ?? false)
  }

  get isOwing() {
    return this.isRequired || this.plan.some((kind) => required.has(kind))
  }

  private get isRequired() {
    return this.current !== null && required.has(this.current.kind)
  }

  act(player: Player, action: ObjectiveAction) {
    if (action.type === 'code') this.current?.enter(player, action.site, action.digits)
    else if (action.type === 'relay') this.current?.relay(player)
    else if (action.type === 'reply') this.current?.reply(player, action.choice)
    else this.current?.lower(player, action.yaw)
  }

  update(dt: number) {
    prepareObjectives()
    this.truce = Math.max(0, this.truce - dt)
    if (!this.current) {
      this.calm -= dt
      if (this.sim.deposited >= this.sim.quota) this.dropOptional()
      if (this.calm <= 0 && this.plan.length > 0) this.launch(this.plan[0], this.destination)
      return
    }
    if (this.sim.deposited >= this.sim.quota && !this.isRequired) this.lapse()
    this.advance(dt)
  }

  launch(kind: PlannedKind, destination: Destination | null = null): boolean {
    const everyoneUp = [...this.sim.players.values()].every((player) => player.status !== 'downed')
    if (this.current || !everyoneUp || this.sim.standing().length === 0) return this.postpone()
    const objective = launchers[kind](this.setting(destination))
    if (!objective) return this.postpone()
    this.moveOn(kind === 'lecture' ? destination : null)
    this.start(objective)
    return true
  }

  setting(destination: Destination | null = null): Setting {
    return { sim: this.sim, rng: this.rng, id: this.nextId++, destination }
  }

  start(objective: Objective) {
    this.current = objective
    this.report(objective, 'started')
  }

  advance(dt: number) {
    if (!this.current) return null
    const objective = this.current
    objective.update(dt)
    if (objective.outcome) this.finish(objective, objective.outcome)
    return objective.outcome
  }

  lapse() {
    if (this.current) this.finish(this.current, 'lapsed')
  }

  private postpone() {
    this.calm = RETRY_SECONDS
    if (++this.attempts >= LAUNCH_ATTEMPTS && !certain.has(this.plan[0])) this.moveOn()
    return false
  }

  private dropOptional() {
    this.plan = this.plan.filter((kind) => required.has(kind))
    this.calm = Math.min(this.calm, RETRY_SECONDS)
  }

  private moveOn(destination: Destination | null = null) {
    this.attempts = 0
    this.plan.shift()
    this.destination = destination
  }

  private finish(objective: Objective, state: Ending) {
    this.current = null
    this.calm = between(this.rng, ...CALM)
    objective.letGo()
    objective.cleanup()
    if (state === 'completed') this.tally.completed++
    if (state === 'failed') this.tally.failed++
    this.report(objective, state)
    if (state === 'completed' && !this.sim.finale) this.reward()
    if (state === 'failed') this.sim.noise(objective.sites[0], FAILURE_NOISE)
  }

  private reward() {
    this.truce = OBJECTIVE_TRUCE_SECONDS
    this.sim.rechargeLights()
  }

  private report(objective: Objective, state: Ending | 'started') {
    this.sim.emit({ type: 'objective', id: objective.id, kind: objective.kind, state })
  }

  view(viewer?: string): ObjectiveView | null {
    return this.current?.view(viewer) ?? null
  }
}

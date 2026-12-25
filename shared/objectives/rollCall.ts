import { Objective, type Setting, type Site, inRoom, limitFor } from './objective.ts'
import { distance } from '../common/math.ts'
import { shuffled } from '../common/rng.ts'
import { ROLL_CALL } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { GameEvent, RollView } from '../game/state.ts'
import { lectureSeats } from '../oddities/odditySites.ts'
import { registersFor } from './registers.ts'
import { type Placement, standAt } from './sites.ts'

const LINES = 1000

type RollAct = Extract<GameEvent, { type: 'roll' }>['act']

class RollCall extends Objective {
  readonly kind = 'rollcall'
  private readonly total: number
  private readonly line: number
  private names: string[] = []
  private called = 0
  private spoken = -1
  private rest = 0

  constructor(setting: Setting, site: Placement) {
    const total = setting.sim.standing().length === 1 ? ROLL_CALL.names.alone : ROLL_CALL.names.together
    super(setting, [site], [ROLL_CALL.openSeconds], limitFor(setting.sim, [site]) + total * ROLL_CALL.nameSeconds)
    this.total = total
    this.line = Math.floor(setting.rng() * LINES)
  }

  get completion() {
    return this.called / this.total
  }

  protected get roll(): RollView {
    return { isOpen: this.register.done, index: Math.floor(this.called), total: this.total, names: this.names, line: this.line, missing: this.missing().map(({ id }) => id) }
  }

  protected keeps(site: Site) {
    return site.done
  }

  protected engage(site: Site) {
    this.names = this.expected().map(({ name }) => name)
    this.settle(site)
  }

  disturb(player: Player) {
    if (!this.register.done || this.rest > 0 || !inRoom(player.body, this.register)) return
    this.called = Math.max(0, Math.floor(this.called) - 1)
    this.spoken = -1
    this.rest = ROLL_CALL.restSeconds
    this.report('lost', this.register)
  }

  protected advance(dt: number) {
    this.rest = Math.max(0, this.rest - dt)
    if (!this.register.done || this.expected().length === 0 || this.missing().length > 0) return
    this.speak()
    const answerAt = this.total - 1 + ROLL_CALL.answerShare
    const wasAnswered = this.called >= answerAt
    this.called += dt / ROLL_CALL.nameSeconds
    if (!wasAnswered && this.called >= answerAt) this.answer(this.emptySeat())
    if (this.called >= this.total) this.outcome = 'completed'
  }

  private get register() {
    return this.sites[0]
  }

  private expected() {
    return this.sim.standing().filter(({ taken }) => !taken)
  }

  private missing() {
    return this.expected().filter(({ body }) => !inRoom(body, this.register))
  }

  private speak() {
    const index = Math.floor(this.called)
    if (index === this.spoken) return
    this.spoken = index
    this.report('called', this.register)
    if (index > 0) this.sim.noise(standAt(this.register), ROLL_CALL.noise)
  }

  private answer({ x, z, yaw }: { x: number; z: number; yaw: number }) {
    const { floor, room } = this.register
    this.report('answered', { x, z, yaw })
    this.sim.seatSleeper({ floor, room, x, z, yaw, variant: 1 })
  }

  private emptySeat() {
    const { floor, room } = this.register
    const away = (seat: { x: number; z: number }) => Math.min(...this.expected().map(({ body }) => distance(body, seat)))
    const seats = lectureSeats(floor, room, this.id).sort((a, b) => away(a) - away(b))
    return seats.find((seat) => away(seat) > ROLL_CALL.seatDistance) ?? seats.at(-1) ?? this.register
  }

  private report(act: RollAct, { x, z, yaw }: { x: number; z: number; yaw: number }) {
    this.sim.emit({ type: 'roll', act, floor: this.register.floor, x, z, yaw })
  }
}

export function launchRollCall(setting: Setting) {
  const [site] = shuffled(setting.rng, registersFor(setting.sim.night))
  return site ? new RollCall(setting, site) : null
}

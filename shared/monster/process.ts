import { type Point, bearing, distance, pointAhead } from '../common/math.ts'
import { DESCENT } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { Replica } from '../map/replica.ts'

export type Wake = 'still' | 'sprint' | 'clock'
export type ProcessView = Point & { id: number; wake: Wake; yaw: number; speed: number; strike: number }

const ARRIVED = 0.05

export class Process {
  readonly id: number
  readonly wake: Wake
  readonly bound: readonly string[]
  at: Point
  yaw = 0
  private speed = 0
  private strike = 0
  private ready = 0
  private clock = 0

  constructor(id: number, wake: Wake, bound: readonly string[], at: Point) {
    this.id = id
    this.wake = wake
    this.bound = bound
    this.at = at
  }

  get untilWake() {
    return this.wake === 'clock' ? Math.max(0, DESCENT.clock.restSeconds - this.clock) : null
  }

  update(dt: number, crew: readonly Player[], replica: Replica, pace: number): Player | null {
    const own = crew.filter(({ id }) => this.bound.includes(id))
    const prey = own.length > 0 ? own : crew
    this.clock = (this.clock + dt) % (DESCENT.clock.restSeconds + DESCENT.clock.runSeconds)
    this.ready = this.isResumed(prey) ? this.ready + dt : 0
    this.speed = 0
    if (this.ready < DESCENT.resumeSeconds) {
      this.strike = 0
      return null
    }
    const target = this.chooseTarget(prey, replica)
    return target && this.hunt(dt, target, replica, pace)
  }

  view(): ProcessView {
    const { id, wake, at: { x, z }, yaw, speed, strike } = this
    return { id, wake, x, z, yaw, speed, strike: strike / DESCENT.strikeSeconds }
  }

  withdraw(to: Point) {
    this.at = to
    this.ready = -DESCENT.calmSeconds
    this.strike = 0
  }

  private isResumed(prey: readonly Player[]) {
    if (this.wake === 'still') return prey.every(({ speed }) => speed < DESCENT.stillSpeed)
    if (this.wake === 'sprint') return prey.some(({ speed }) => speed > DESCENT.sprintSpeed)
    return this.clock >= DESCENT.clock.restSeconds
  }

  private chooseTarget(prey: readonly Player[], replica: Replica) {
    const measureReach = ({ body }: Player) => replica.measureLength(this.at, body)
    const wanted = this.wake === 'sprint' ? prey.filter(({ speed }) => speed > DESCENT.sprintSpeed) : prey
    return wanted.map((player) => ({ player, length: measureReach(player) })).filter(({ length }) => length < Infinity).sort((a, b) => a.length - b.length)[0]?.player ?? null
  }

  private hunt(dt: number, target: Player, replica: Replica, pace: number): Player | null {
    const isNear = distance(this.at, target.body) < DESCENT.reach && replica.clear(this.at, target.body)
    this.strike = isNear ? this.strike + dt : 0
    if (this.strike >= DESCENT.strikeSeconds) return target
    let stride = pace * dt
    while (stride > 0 && distance(this.at, target.body) > DESCENT.closest) {
      const next = replica.next(this.at, target.body)
      if (!next) break
      const left = distance(this.at, next)
      if (left > ARRIVED) this.yaw = bearing(this.at, next)
      const step = Math.min(stride, left)
      this.at = left <= stride ? { ...next } : pointAhead(this.at, bearing(this.at, next), step)
      this.speed += step / dt
      stride -= step
      if (left < 1e-6) break
    }
    return null
  }
}

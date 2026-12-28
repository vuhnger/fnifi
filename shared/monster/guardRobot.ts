import { EXIT, doors } from '../map/building.ts'
import { bearing, closest, wrapAngle } from '../common/math.ts'
import { doorAt } from '../map/grid.ts'
import { type Rng, between } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { type ItemKind, GUARD_ROBOT } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { EventOf, GuardRobotState, GuardRobotView } from '../game/state.ts'
import { Bolt } from '../objects/bolt.ts'
import { type Body, gap } from '../map/world.ts'
import { FOOT, Walker, travelCost } from './walker.ts'

type Act = EventOf<'guardRobot'>['act']

const REPATH_SECONDS = 0.4
const RETRY_SECONDS = 4
const DOOR_GAP = 0.7
const STOPS = 8
const NEARBY_STOPS = 0.6

export class GuardRobot extends Walker {
  state: GuardRobotState = 'absent'
  readonly bolt: Bolt
  private target: string | null = null
  private loot: readonly ItemKind[] = []
  private lastSeen: Body | null = null
  private timer = 0
  private shift = 0
  private noticed = 0
  private unseen = 0
  private passed = -1
  private readonly spared = new Map<string, number>()

  constructor(sim: Simulation, rng: Rng) {
    super(sim, rng)
    this.bolt = new Bolt(sim, rng)
  }

  protected get rushing() {
    return false
  }

  reset() {
    this.leave()
    this.body = { ...EXIT }
    this.bolt.reset()
    this.spared.clear()
    this.timer = GUARD_ROBOT.arrival * this.ease.wait
  }

  view(): GuardRobotView | null {
    const { body, yaw, speed, state, target, loot } = this
    return state === 'absent' ? null : { ...body, yaw, speed, state, target, loot }
  }

  update(dt: number) {
    this.speed = 0
    if (this.state === 'absent') return this.wait(dt)
    this.shift -= dt
    if (this.isOffDuty && this.isUnseenAt(this.body, this.present())) return this.leave()
    this.watch(dt)
    if (this.state === 'round') return this.walkRound(dt)
    if (this.state === 'approach') return this.approach(dt)
    this.timer -= dt
    if (this.state === 'lock') return this.turnKey(dt)
    if (this.state === 'search') this.yaw = wrapAngle(this.yaw + Math.sin(this.timer * 1.7) * dt)
    if (this.timer > 0) return
    if (this.state === 'seize') this.stand('receipt', GUARD_ROBOT.receiptSeconds)
    else this.resume()
  }

  private get ease() {
    return this.sim.players.size > 1 ? { pace: 1, wait: 1 } : GUARD_ROBOT.alone
  }

  private get isOffDuty() {
    return this.sim.finale !== null || this.sim.hasTruce || this.shift <= 0
  }

  private wait(dt: number) {
    const { night, finale, hasTruce } = this.sim
    this.timer -= dt
    if (this.timer > 0 || finale || hasTruce || !hasDanger(night, 'guardRobot')) return
    const start = this.hideout(GUARD_ROBOT.startDistance)
    if (!start) {
      this.timer = RETRY_SECONDS
      return
    }
    this.body = start
    this.shift = between(this.rng, ...GUARD_ROBOT.shiftSeconds)
    this.resume()
    this.announce('arrived', null)
  }

  leave() {
    this.state = 'absent'
    this.goal = this.target = this.lastSeen = null
    this.loot = []
    this.path = []
    this.noticed = 0
    this.timer = between(this.rng, ...GUARD_ROBOT.restSeconds) * this.ease.wait
  }

  private resume() {
    this.state = 'round'
    this.target = null
    this.loot = []
    this.noticed = 0
    this.passed = -1
    this.timer = 0
    this.stroll(this.nextStop())
  }

  private stand(state: GuardRobotState, seconds: number) {
    this.state = state
    this.timer = seconds
  }

  private nextStop() {
    const stops = this.openSpots(STOPS)
    const near = this.rng() < NEARBY_STOPS ? (stop: Body) => this.playerDistance(stop) : (stop: Body) => travelCost(stop, this.body)
    return closest(stops, near) ?? this.body
  }

  private walkRound(dt: number) {
    if (this.timer > 0) {
      this.timer -= dt
      return
    }
    if (this.follow(dt, GUARD_ROBOT.walk * this.ease.pace)) {
      this.stroll(this.nextStop())
      this.timer = between(this.rng, ...GUARD_ROBOT.pauseSeconds)
    }
    this.passDoor()
  }

  private passDoor() {
    const under = doorAt(this.body)
    if (under >= 0) {
      this.passed = under
      return
    }
    const door = doors[this.passed]
    if (door && gap(door, this.body) < DOOR_GAP) return
    this.passed = -1
    if (door && !this.isOffDuty && this.rng() < GUARD_ROBOT.lockChance && this.bolt.fits(door.id)) this.lockUp(door.id)
  }

  private lockUp(door: number) {
    this.passed = door
    this.stand('lock', GUARD_ROBOT.lockTurnSeconds)
  }

  private turnKey(dt: number) {
    this.face(doors[this.passed], dt, FOOT.turn)
    if (this.timer > 0) return
    if (this.bolt.fits(this.passed)) {
      this.bolt.lock(this.passed)
      this.announce('locked', null)
    }
    this.passed = -1
    this.state = 'round'
  }

  private watch(dt: number) {
    for (const [id, left] of this.spared) this.spared.set(id, left - dt)
    const lit = this.isOffDuty || this.state === 'seize' || this.state === 'receipt' ? null : this.nearestLight()
    this.unseen = lit ? 0 : this.unseen + dt
    this.noticed = lit ? this.noticed + dt : Math.max(0, this.noticed - dt)
    if (!lit || this.noticed < GUARD_ROBOT.noticeSeconds) return
    const isNew = this.target !== lit.id
    this.target = lit.id
    this.lastSeen = { ...lit.body }
    if (this.state !== 'approach') this.repathIn = 0
    this.state = 'approach'
    if (isNew) this.announce('spotted', lit.id)
  }

  private nearestLight() {
    const lit = this.sim.standing().filter((player) => this.sees(player))
    return closest(lit, ({ body }) => gap(body, this.body))
  }

  private sees(player: Player) {
    if (player.status !== 'active' || !this.sim.isLit(player) || (this.spared.get(player.id) ?? 0) > 0) return false
    return this.hasClearLine(player.body, GUARD_ROBOT.sight)
  }

  private approach(dt: number) {
    const player = this.sim.players.get(this.target ?? '')
    const isInSight = player !== undefined && this.sees(player)
    if (isInSight && gap(player.body, this.body) < GUARD_ROBOT.reach && this.canTouch(player)) return this.take(player)
    if (this.unseen > GUARD_ROBOT.loseSeconds || !this.lastSeen || this.isOffDuty) return this.stand('search', GUARD_ROBOT.searchSeconds)
    if (this.isRepathDue(dt, REPATH_SECONDS)) this.travel(this.lastSeen)
    const pace = GUARD_ROBOT.approach * this.ease.pace
    if (this.follow(dt, pace) && isInSight) this.moveCloser(dt, pace, player.body)
  }

  private take(player: Player) {
    this.yaw = bearing(this.body, player.body)
    this.spared.set(player.id, GUARD_ROBOT.spareSeconds)
    this.target = player.id
    this.loot = this.sim.confiscate(player)
    const count = this.loot.length
    this.announce(count > 0 ? 'taken' : 'empty', player.id, count)
    if (count > 0) this.stand('seize', GUARD_ROBOT.seizeSeconds)
    else this.stand('receipt', GUARD_ROBOT.receiptSeconds)
  }

  private announce(act: Act, player: string | null, count = 0) {
    this.sim.emit({ type: 'guardRobot', act, player, count, ...this.body })
  }
}

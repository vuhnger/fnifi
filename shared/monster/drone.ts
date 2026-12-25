import { bearing, clamp, distance, wrapAngle } from '../common/math.ts'
import type { PathCost } from '../map/nav.ts'
import { between, pick } from '../common/rng.ts'
import { DRONE, EYE_STANDING, JUMP_HEIGHT, NIGHT_SECONDS } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { DroneState, DroneView, GameEvent } from '../game/state.ts'
import { EXIT } from '../map/building.ts'
import { isSafe } from './stench.ts'
import { FOOT, Walker, gap } from './walker.ts'
import type { Body } from '../map/world.ts'

type Act = Extract<GameEvent, { type: 'drone' }>['act']

const REPATH_SECONDS = 0.3

export class Drone extends Walker {
  state: DroneState = 'absent'
  private target: string | null = null
  private lastSeen: Body = this.body
  private hasFlown = false
  private launchAt = 0
  private retryIn = 0
  private battery = 0
  private since = 0
  private unseen = 0
  private fixIn = 0
  private repathIn = 0
  private throttle = 1

  protected get rushing() {
    return true
  }

  protected override get doorSeconds() {
    return DRONE.doorSeconds
  }

  protected override passage(closed: number): PathCost {
    return { ...super.passage(closed), lift: undefined }
  }

  get isFlying() {
    return this.state !== 'absent'
  }

  reset() {
    this.land()
    this.body = { ...EXIT }
    this.hasFlown = false
    this.retryIn = 0
    this.launchAt = between(this.rng, ...DRONE.launchSeconds)
  }

  view(): DroneView | null {
    const { body, yaw, speed, state, target } = this
    return this.isFlying ? { ...body, yaw, speed, state, target } : null
  }

  update(dt: number) {
    this.speed = 0
    if (!this.isFlying) return this.wait(dt)
    this.battery -= dt
    this.since += dt
    const prey = this.prey()
    if (this.battery <= 0 || !prey) return this.detonate()
    if (this.state === 'dive') return this.dive(dt)
    this.track(dt, prey)
    if (this.state === 'aim') this.aim(prey)
    else this.hunt(dt, prey)
  }

  intercept(spot: Body) {
    if (!this.isFlying || gap(this.body, spot) > DRONE.bottleReach) return false
    this.detonate()
    return true
  }

  private wait(dt: number) {
    const { night, elapsed, finale, objectives, monster } = this.sim
    if (this.hasFlown || night !== DRONE.night || elapsed < this.launchAt || elapsed >= NIGHT_SECONDS) return
    this.retryIn -= dt
    if (this.retryIn > 0 || finale || objectives.current) return
    this.retryIn = DRONE.retrySeconds
    const exposed = this.sim.standing().filter((player) => player.status === 'active' && !isSafe(player))
    const start = exposed.length > 0 ? this.hideout(DRONE.startDistance) : null
    if (!start || !monster.withdraw()) return
    this.body = start
    this.battery = DRONE.batterySeconds
    this.enter('hunt')
    this.lockOn(pick(this.rng, exposed))
  }

  private land() {
    this.enter('absent')
    this.target = null
    this.goal = null
    this.path = []
  }

  private enter(state: DroneState) {
    this.state = state
    this.since = 0
    this.repathIn = 0
    this.throttle = DRONE.slowest
  }

  private prey() {
    const standing = this.sim.standing()
    const current = standing.find(({ id }) => id === this.target)
    if (current) return current
    const next = this.nearestTo(this.body)
    if (next) this.lockOn(next)
    return next
  }

  private lockOn(player: Player) {
    this.target = player.id
    this.lastSeen = { ...player.body }
    this.unseen = player.status === 'hidden' ? Infinity : 0
    this.fixIn = DRONE.fixSeconds
    this.announce('locked', player.id)
  }

  private track(dt: number, prey: Player) {
    this.fixIn -= dt
    const isFixed = this.fixIn <= 0 && prey.status === 'active' && !isSafe(prey)
    this.unseen = this.senses(prey) ? 0 : this.unseen + dt
    if (this.unseen > 0 && !isFixed) return
    this.lastSeen = { ...prey.body }
    this.fixIn = DRONE.fixSeconds
  }

  private senses(prey: Player) {
    if (prey.status === 'hidden') return this.unseen < DRONE.memorySeconds
    return !isSafe(prey) && this.hasLineTo(prey, DRONE.sight)
  }

  private hasLineTo({ body }: Player, range: number) {
    return gap(body, this.body) < range && this.sim.world.clear(this.body.floor, this.body, body, EYE_STANDING)
  }

  private canDive(prey: Player) {
    return this.unseen === 0 && this.hasLineTo(prey, DRONE.diveFrom)
  }

  private hunt(dt: number, prey: Player) {
    if (this.canDive(prey)) {
      this.enter('aim')
      return this.announce('aim', prey.id)
    }
    this.repathIn -= dt
    if (this.repathIn <= 0) {
      this.repathIn = REPATH_SECONDS
      this.travel(this.lastSeen)
    }
    const heading = this.yaw
    this.follow(dt, DRONE.speed * this.throttle)
    const turn = Math.abs(wrapAngle(this.yaw - heading))
    this.throttle = this.speed === 0 ? DRONE.slowest : clamp(this.throttle + DRONE.pickUp * dt - DRONE.drift * turn, DRONE.slowest, 1)
  }

  private aim(prey: Player) {
    if (!this.canDive(prey)) return this.enter('hunt')
    this.yaw = bearing(this.body, prey.body)
    if (this.since >= DRONE.aimSeconds) this.enter('dive')
  }

  private dive(dt: number) {
    const stride = DRONE.diveSpeed * dt
    const body = this.sim.world.move(this.body, Math.sin(this.yaw) * stride, Math.cos(this.yaw) * stride, FOOT.radius, JUMP_HEIGHT)
    const flown = distance(body, this.body)
    this.body = body
    this.speed = flown / dt
    const isTouching = this.sim.standing().some((player) => gap(player.body, body) < DRONE.fuse)
    if (isTouching || flown < stride / 2 || this.since >= DRONE.diveSeconds) this.detonate()
  }

  private detonate() {
    const victim = this.nearestVictim()
    this.land()
    this.hasFlown = true
    this.announce('blast', victim?.id ?? null)
    if (victim) this.sim.capture(victim, 'caught', 'drone')
    if (this.sim.monster.state === 'absent') this.sim.monster.summon()
  }

  private nearestVictim() {
    const isExposed = (player: Player) => !isSafe(player) && (player.status === 'active' || (player.id === this.target && this.unseen === 0))
    const reached = this.sim.standing().filter((player) => isExposed(player) && this.hasLineTo(player, DRONE.blast))
    return reached.sort((a, b) => gap(a.body, this.body) - gap(b.body, this.body))[0] ?? null
  }

  private announce(act: Act, player: string | null) {
    this.sim.emit({ type: 'drone', act, player, ...this.body })
  }
}

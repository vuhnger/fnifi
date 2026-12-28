import { between } from '../common/rng.ts'
import { angleOff, bearing, closest } from '../common/math.ts'
import { lockers } from '../map/furniture/furniture.ts'
import { EXIT } from '../map/building.ts'
import { CAVA, POSSESSION, SHELTER_SECONDS } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { PossessionState, PossessionView } from '../game/state.ts'
import { isWalkable } from '../map/grid.ts'
import { type Body, gap } from '../map/world.ts'
import { getStepOut } from '../player/hiding.ts'
import { DRAINED_LOOK, type Look } from '../player/look.ts'
import { misspell } from '../player/misspelling.ts'
import { isCatchable } from './stench.ts'
import { Walker, travelCost } from './walker.ts'

const REPATH_SECONDS = 0.3
const LOCKER_REACH = 1.2
const NEARBY = 2.5

export class Possession extends Walker {
  isActive = false
  isSurvived = false
  private state: PossessionState = 'waking'
  private host: Player | null = null
  private name = ''
  private look: Look | null = null
  private left = 0
  private pause = 0
  private grip = 0
  private lastPull = 0
  private isRunning = true
  private paceLeft = 0
  private unseen = 0
  private target: Player | null = null
  private avoided: Player | null = null
  private lastSeen: Body | null = null
  private knownLocker: number | null = null

  protected get rushing() {
    return this.isRunning
  }

  reset() {
    this.isActive = false
    this.host = this.target = this.avoided = null
    this.body = { ...EXIT }
  }

  begin(victim: Player, from: Body) {
    const isAlone = this.sim.unharmed().every((player) => player === victim)
    this.reset()
    this.isActive = true
    this.name = misspell(victim.name, [...this.sim.players.values()].map(({ name }) => name))
    this.look = isAlone ? victim.look : DRAINED_LOOK
    this.left = isAlone ? POSSESSION.secondsAlone : POSSESSION.seconds
    this.grip = this.wounds = this.stuck = this.doorTimer = 0
    this.path = []
    this.goal = this.lastSeen = null
    this.knownLocker = null
    this.host = isAlone ? null : victim
    victim.taken = isAlone ? null : 'possessed'
    if (isAlone) victim.sheltered = Math.max(victim.sheltered, SHELTER_SECONDS)
    this.body = { ...from }
    this.body = this.hideout(POSSESSION.wakeDistance) ?? { ...from }
    this.yaw = bearing(this.body, from)
    this.carry()
    this.enter('waking', POSSESSION.wakeSeconds)
    this.announce('waking')
  }

  end() {
    if (!this.isActive) return
    const { host } = this
    this.isSurvived = host ? this.others().length > 0 : this.sim.unharmed().length > 0
    this.announce('over')
    this.reset()
    if (!host) return
    host.taken = null
    host.sheltered = SHELTER_SECONDS
    host.concussed = POSSESSION.confusedSeconds
  }

  struggle(player: Player) {
    if (player !== this.host || this.state === 'waking' || this.sim.time - this.lastPull < POSSESSION.struggle.restSeconds) return
    this.lastPull = this.sim.time
    this.grip = Math.min(1, this.grip + POSSESSION.struggle.gain)
  }

  stun(isCava: boolean) {
    if (this.state === 'waking') return false
    if (isCava) this.cripple()
    this.enter('stunned', isCava ? CAVA.stunSeconds : POSSESSION.stunSeconds)
    this.announce('stunned')
    return true
  }

  sawHide(player: Player, locker: number) {
    if (this.isActive && this.state === 'hunt' && this.target === player && this.unseen < POSSESSION.sawHideSeconds) this.knownLocker = locker
  }

  update(dt: number) {
    if (!this.isActive) return
    this.speed = 0
    this.pause -= dt
    if (this.state !== 'waking') this.left -= dt
    this.grip = Math.max(0, this.grip - POSSESSION.struggle.fadePerSecond * dt)
    this.drag = 1 - this.grip * POSSESSION.struggle.slowdown
    if (this.isOver()) return this.end()
    if (this.state === 'hunt') this.hunt(dt)
    else if (this.pause <= 0) this.choose()
    if (this.isActive) this.carry()
  }

  private isOver() {
    const isHostGone = this.host !== null && (this.host.status !== 'active' || this.sim.players.get(this.host.id) !== this.host)
    return this.left <= 0 || isHostGone || this.sim.finale !== null || this.others().length === 0
  }

  private others() {
    return this.sim.unharmed().filter((player) => player !== this.host)
  }

  private enter(state: PossessionState, pause = 0) {
    this.state = state
    this.pause = pause
  }

  private carry() {
    if (!this.host) return
    this.host.body = { ...this.body }
    this.host.yaw = this.yaw
    this.host.speed = this.speed
  }

  private announce(act: PossessionState | 'over') {
    this.sim.emit({ type: 'possession', act, player: act === 'over' ? (this.host?.id ?? null) : null, floor: this.body.floor, x: this.body.x, z: this.body.z })
  }

  private choose() {
    const prey = this.sim.standing()
    if (prey.length === 0) return this.search(null)
    const others = prey.filter((player) => player !== this.avoided)
    const visible = prey.filter((player) => this.sees(player))
    const candidates = [visible, others, prey].find(({ length }) => length > 0)!
    const next = closest(candidates, ({ body }) => travelCost(body, this.body))!
    this.target = next
    this.knownLocker = null
    this.unseen = visible.includes(next) ? 0 : POSSESSION.loseSeconds
    this.lastSeen = visible.includes(next) ? { ...next.body } : this.near(next.body)
    this.repathIn = 0
    this.enter('hunt')
    this.announce('hunt')
  }

  private near(body: Body): Body {
    const spot = this.blurred(body, POSSESSION.blur)
    return isWalkable(spot) && this.isOpen(spot) ? spot : body
  }

  private sees(player: Player) {
    if (!isCatchable(player)) return false
    const away = gap(this.body, player.body)
    if (away > (player.crouched ? POSSESSION.crouchedSight : POSSESSION.sight)) return false
    if (away > NEARBY && angleOff(this.body, this.yaw, player.body) > POSSESSION.cone) return false
    return this.hasView(player)
  }

  private hunt(dt: number) {
    const { target } = this
    if (!target || !this.sim.standing().includes(target)) return this.search(null)
    const closest = this.sim.standing().find((player) => this.isWithinReach(player))
    if (closest) return this.seize(closest)
    if (target.status === 'hidden' && this.knownLocker !== null) return this.open(target, this.knownLocker, dt)
    if (this.sees(target)) {
      this.unseen = 0
      this.lastSeen = { ...target.body }
    } else {
      this.unseen += dt
      const visible = this.unseen > POSSESSION.loseSeconds ? this.sim.standing().find((player) => this.sees(player)) : undefined
      if (visible) this.target = visible
    }
    const hasArrived = this.chase(dt, this.lastSeen!)
    if (hasArrived && this.unseen === 0) this.moveCloser(dt, POSSESSION.run * this.drag, target.body)
    else if (hasArrived) this.search(target)
  }

  private chase(dt: number, goal: Body) {
    this.paceLeft -= dt
    if (this.paceLeft <= 0) {
      this.isRunning = !this.isRunning
      this.paceLeft = between(this.rng, ...(this.isRunning ? POSSESSION.runSeconds : POSSESSION.lopeSeconds))
    }
    if (this.isRepathDue(dt, REPATH_SECONDS) && (!this.goal || gap(this.goal, goal) > 0.4 || this.path.length === 0)) this.travel(goal)
    return this.follow(dt, this.isRunning ? POSSESSION.run : POSSESSION.lope)
  }

  private open(target: Player, locker: number, dt: number) {
    const front = getStepOut(lockers[locker])
    const hasArrived = this.chase(dt, front)
    if ((hasArrived || gap(this.body, front) < LOCKER_REACH) && this.canTouch(target)) this.seize(target)
    else if (hasArrived) this.search(target)
  }

  private search(lost: Player | null) {
    this.avoided = lost
    this.target = null
    this.enter('search', POSSESSION.searchSeconds)
  }

  private isWithinReach(player: Player) {
    return gap(this.body, player.body) < POSSESSION.reach && this.canTouch(player) && this.sees(player)
  }

  private seize(player: Player) {
    this.yaw = bearing(this.body, player.body)
    this.avoided = this.target = null
    this.enter('gloat', POSSESSION.gloatSeconds)
    this.sim.capture(player, 'caught', 'possessed')
  }

  view(): PossessionView | null {
    if (!this.isActive || !this.look) return null
    return { ...this.body, name: this.name, look: this.look, yaw: this.yaw, speed: this.speed, state: this.state, left: Math.max(0, this.left), grip: this.grip }
  }
}

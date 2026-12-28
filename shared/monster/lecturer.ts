import { angleOff, closest } from '../common/math.ts'
import { CAVA, LECTURER, PROWL } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { EventOf, LecturerState, LecturerView } from '../game/state.ts'
import { findDoorstep } from '../player/hiding.ts'
import { type Body, gap } from '../map/world.ts'
import { isCatchable } from './stench.ts'
import { Walker, travelCost } from './walker.ts'

type Spot = Body & { yaw: number }

export class Lecturer extends Walker {
  state: LecturerState = 'absent'
  private since = 0
  private huntLeft = 0
  private stunSeconds = 0
  private target: Player | null = null
  private knownHider: Player | null = null
  private wasStruck = false
  private fury = 0

  protected get rushing() {
    return true
  }

  get isPresent() {
    return this.state !== 'absent' && this.state !== 'leave'
  }

  get isHunting() {
    return this.isPresent && this.state !== 'write' && this.state !== 'stare'
  }

  reset() {
    this.state = 'absent'
    this.target = this.knownHider = null
    this.wasStruck = false
    this.wounds = this.stuck = this.doorTimer = 0
    this.path = []
  }

  write({ floor, x, z, yaw }: Spot) {
    this.reset()
    this.body = { floor, x, z }
    this.yaw = yaw
    this.enter('write')
  }

  stare(player: Player | null) {
    if (this.isHunting || !this.isPresent) return
    this.target = player
    const state = player ? 'stare' : 'write'
    if (this.state !== state) this.enter(state)
  }

  hunt(prey: Player | null, seconds: number, fury = 0) {
    this.fury = fury
    this.target = prey
    this.huntLeft = seconds
    this.wasStruck = false
    this.enter('rage')
  }

  comeHunting(seconds: number) {
    const [player] = this.sim.standing()
    if (!player) return false
    this.reset()
    this.body = { ...player.body }
    const place = this.hideout(PROWL.distance)
    if (!place) return false
    this.body = { ...place }
    this.hunt(this.findNearestPlayer(place), seconds)
    return true
  }

  collapse() {
    this.stunSeconds = this.huntLeft = LECTURER.stunSeconds
    this.enter('stunned')
  }

  leave() {
    if (this.isPresent) this.enter('leave')
  }

  takeInsult() {
    const { wasStruck } = this
    this.wasStruck = false
    return wasStruck
  }

  sawHide(player: Player) {
    if (this.state === 'hunt' && this.target === player && this.hasClearLine(player.body, LECTURER.sawHideRange)) this.knownHider = player
  }

  strikeBack(isCava: boolean) {
    this.wasStruck = true
    if (isCava) this.cripple()
    if (!this.isHunting) return
    this.stunSeconds = isCava ? CAVA.stunSeconds : LECTURER.stunSeconds
    this.enter('stunned')
  }

  update(dt: number) {
    this.since += dt
    this.speed = 0
    if (this.isHunting) this.huntLeft -= dt
    if (this.isHunting && this.state !== 'attack' && (this.huntLeft <= 0 || this.sim.standing().length === 0)) return this.leave()
    if (this.state === 'stare' && this.target) this.face(this.target.body, dt, LECTURER.turn)
    if (this.state === 'rage') this.rage(dt)
    else if (this.state === 'hunt') this.pursue(dt)
    else if (this.state === 'attack') this.attack(dt)
    else if (this.state === 'search' && this.since > LECTURER.searchSeconds) this.choose()
    else if (this.state === 'stunned' && this.since > this.stunSeconds) this.choose()
    else if (this.state === 'leave' && this.since > LECTURER.leaveSeconds) this.reset()
  }

  private enter(state: LecturerState) {
    this.state = state
    this.since = 0
    this.repathIn = 0
    this.announce(state)
  }

  private announce(act: EventOf<'lecturer'>['act']) {
    const { floor, x, z } = this.body
    this.sim.emit({ type: 'lecturer', act, floor, x, z })
  }

  private rage(dt: number) {
    if (this.target) this.face(this.target.body, dt, LECTURER.turn)
    if (this.since < LECTURER.rageSeconds) return
    if (this.target?.status === 'active' && this.sim.standing().includes(this.target)) this.enter('hunt')
    else this.choose()
  }

  private choose() {
    const prey = this.sim.standing().filter((player) => player.status === 'active')
    this.target = closest(prey, ({ body }) => travelCost(body, this.body))
    this.knownHider = null
    if (this.target) this.enter('hunt')
    else if (this.state !== 'search') this.enter('search')
  }

  private isWatched() {
    return this.sim.standing().some((player) => player.status === 'active' && angleOff(player.body, player.yaw, this.body) < LECTURER.seenCone && this.watching(player, this.body))
  }

  private pursue(dt: number) {
    const { target } = this
    if (!target || !this.sim.standing().includes(target)) return this.choose()
    if (target.status === 'hidden' && this.knownHider !== target) return this.enter('search')
    const speed = (this.isWatched() ? LECTURER.walk : LECTURER.run) * (1 + this.fury * LECTURER.fury.speed)
    const doorstep = findDoorstep(target)
    if (gap(this.body, doorstep) < LECTURER.reach && this.canReach(target)) return this.enter('attack')
    if (this.isRepathDue(dt, LECTURER.repathSeconds)) this.travel(doorstep)
    if (this.follow(dt, speed) && target.status === 'active') this.moveCloser(dt, speed, target.body)
  }

  private canReach(player: Player) {
    return this.canTouch(player) && (isCatchable(player) || this.knownHider === player)
  }

  private attack(dt: number) {
    const { target } = this
    if (target) this.face(target.body, dt, LECTURER.turn)
    if (this.since < LECTURER.windUpSeconds - this.fury * LECTURER.fury.windUpSeconds) return
    const isHit = target !== null && this.sim.standing().includes(target) && gap(this.body, findDoorstep(target)) < LECTURER.reach && this.canReach(target)
    this.announce(isHit ? 'hit' : 'miss')
    if (!isHit) return this.enter('search')
    this.sim.capture(target, 'caught', 'lecturer')
    if (this.fury === 0) return this.leave()
    this.huntLeft *= LECTURER.sated
    this.enter('search')
  }

  view(): LecturerView | null {
    if (this.state === 'absent') return null
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, target: this.target?.id ?? null }
  }
}

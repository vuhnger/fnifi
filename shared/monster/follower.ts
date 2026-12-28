import { angleOff, bearing, clamp, closest, pointAhead } from '../common/math.ts'
import { between, pick } from '../common/rng.ts'
import { BEAM, FOLLOWER, NIGHT_SECONDS } from '../game/rules.ts'
import { hasDanger } from '../game/nights.ts'
import type { Player } from '../game/simulation.ts'
import type { FollowerState, FollowerView } from '../game/state.ts'
import { isAlone } from '../game/pacing.ts'
import { findWay } from '../map/aisles.ts'
import { doorAt, isWalkable, nearestWalkable } from '../map/grid.ts'
import { pathLength, createRegion } from '../map/nav.ts'
import { type Body, gap } from '../map/world.ts'
import { findDoorstep } from '../player/hiding.ts'
import { isSafe } from './stench.ts'
import { FOOT, Walker } from './walker.ts'

export class Follower extends Walker {
  state: FollowerState = 'absent'
  victim: Player | null = null
  private hiddenFrom: string | null = null
  private last: string | null = null
  private wait = 0
  private stateTime = 0
  private crept = 0
  private lit = 0
  private away = 0
  private isStanding = false
  private glimpse = 0
  private untilGlimpse = 0

  protected get rushing() {
    return false
  }

  reset() {
    this.vanish()
    this.last = null
    this.wait = between(this.rng, ...FOLLOWER.firstSeconds[this.pacing])
  }

  view(viewer?: string): FollowerView | null {
    const { body, yaw, speed, state, victim } = this
    if (state === 'absent' || (viewer !== undefined && viewer === this.hiddenFrom && this.glimpse <= 0)) return null
    return { ...body, yaw, speed, state, target: victim?.id ?? null }
  }

  getChill(viewer?: string) {
    if (!this.victim || this.victim.id !== viewer) return 0
    const { steps, from } = FOLLOWER.chill
    return Math.ceil(clamp(1 - (this.away - FOLLOWER.reach) / from, 0, 1) * steps) / steps
  }

  struck() {
    if (!this.victim) return false
    this.release()
    return true
  }

  update(dt: number) {
    this.speed = 0
    this.stateTime += dt
    if (this.state === 'absent') return this.rest(dt)
    if (this.state === 'leave') return this.depart(dt)
    const { victim } = this
    if (!victim || !this.mayFollow(victim) || !this.isInTouch(dt, victim)) return this.release()
    this.showItself(dt, victim)
    if (this.isHeldByLight(dt, victim)) return
    if (this.state === 'reach') this.grasp(dt, victim)
    else this.shadow(dt, victim)
  }

  private get pacing() {
    return this.sim.players.size === 1 ? 'alone' : 'together'
  }

  private get isWelcome() {
    const { night, finale, hasTruce, drone, elapsed } = this.sim
    return hasDanger(night, 'follower') && !finale && !hasTruce && !drone.isFlying && elapsed < NIGHT_SECONDS
  }

  private mayFollow(player: Player) {
    const { monster, surgeon } = this.sim
    const isTaken = player.taken !== null || player.held || player.seat !== null
    return this.isWelcome && this.sim.standing().includes(player) && !isSafe(player) && !isTaken && monster.prey !== player.id && surgeon.prey !== player.id
  }

  private enter(state: FollowerState) {
    this.state = state
    this.stateTime = 0
  }

  private vanish() {
    this.enter('absent')
    this.victim = null
    this.hiddenFrom = null
    this.path = []
  }

  private release() {
    this.victim = null
    this.glimpse = 0
    this.wait = between(this.rng, ...FOLLOWER.restSeconds[this.pacing])
    this.enter('leave')
    this.path = []
    const near = this.playerDistance(this.body) - 1
    const { body, yaw } = this
    const behind = nearestWalkable({ floor: body.floor, ...pointAhead(body, yaw + Math.PI, FOLLOWER.start.farthest) })
    const spots = [behind, ...this.openSpots(FOLLOWER.samples)].filter(createRegion(body, this.openPassage()))
    const refuge = closest(spots, (spot) => -this.playerDistance(spot))
    if (!spots.some((spot) => this.startWalk(spot) && this.path.every((step) => this.playerDistance(step) > near)) && refuge) this.startWalk(refuge)
  }

  private depart(dt: number) {
    this.follow(dt, FOLLOWER.pace)
    const witnesses = this.present().filter(({ id }) => id !== this.hiddenFrom)
    if (this.stateTime > FOLLOWER.leaveSeconds || this.isUnseenAt(this.body, witnesses)) this.vanish()
  }

  private rest(dt: number) {
    if (!this.isWelcome) return
    this.wait -= dt
    if (this.wait > 0) return
    this.wait = FOLLOWER.retrySeconds
    const able = this.sim.standing().filter((player) => this.mayFollow(player) && player.status === 'active')
    const fresh = able.filter(({ id }) => id !== this.last)
    const victim = able.length > 0 ? pick(this.rng, fresh.length > 0 ? fresh : able) : null
    const spot = victim && this.spotBehind(victim)
    if (spot) this.begin(victim, spot)
  }

  private begin(victim: Player, spot: Body) {
    this.victim = victim
    this.last = this.hiddenFrom = victim.id
    this.body = spot
    this.yaw = bearing(spot, victim.body)
    this.crept = this.lit = this.repathIn = this.glimpse = 0
    this.untilGlimpse = FOLLOWER.glimpse.restSeconds
    this.isStanding = false
    this.enter('follow')
    this.isInTouch(0, victim)
  }

  private spotBehind({ body, yaw }: Player): Body | null {
    const { nearest, farthest } = FOLLOWER.start
    const players = this.present()
    const spots = Array.from({ length: FOLLOWER.samples }, () => {
      const angle = yaw + Math.PI + between(this.rng, -FOLLOWER.start.cone, FOLLOWER.start.cone)
      return nearestWalkable({ floor: body.floor, ...pointAhead(body, angle, between(this.rng, nearest, farthest)) })
    })
    const isFit = (spot: Body) => gap(spot, body) >= nearest && doorAt(spot) < 0 && isWalkable(spot) && this.isOpen(spot) && this.isUnseenAt(spot, players)
    return spots.find((spot) => isFit(spot) && this.measureWay(spot, body) <= FOLLOWER.start.path) ?? null
  }

  private openPassage() {
    return { ...this.passage(Infinity), lift: undefined }
  }

  private measureWay(from: Body, to: Body) {
    const path = findWay(from, to, this.openPassage())
    return path ? pathLength([from, ...path]) : Infinity
  }

  private startWalk(goal: Body) {
    this.path = findWay(this.body, goal, this.openPassage()) ?? []
    this.step = 0
    return this.path.length > 0
  }

  private isInTouch(dt: number, victim: Player) {
    if (!this.isRepathDue(dt, FOLLOWER.repathSeconds)) return true
    if (!this.startWalk(findDoorstep(victim))) return false
    this.away = pathLength([this.body, ...this.path])
    return this.away < FOLLOWER.loseDistance
  }

  private showItself(dt: number, victim: Player) {
    this.glimpse = Math.max(0, this.glimpse - dt)
    this.untilGlimpse -= dt
    const { range, cone, seconds, restSeconds } = FOLLOWER.glimpse
    if (this.untilGlimpse > 0 || !isAlone(victim.body, this.sim.standing().map(({ body }) => body))) return
    if (gap(victim.body, this.body) > range || angleOff(victim.body, victim.yaw, this.body) > cone || !this.watching(victim, this.body)) return
    this.glimpse = seconds
    this.untilGlimpse = seconds + restSeconds
  }

  private isHeldByLight(dt: number, victim: Player) {
    const holder = this.sim.standing().find((player) => player !== victim && this.isInBeam(player))
    this.lit = clamp(this.lit + (holder ? dt : -dt * FOLLOWER.light.fade), 0, FOLLOWER.light.seconds)
    if (this.lit >= FOLLOWER.light.seconds) this.release()
    else if (holder) {
      if (this.state !== 'lit') this.enter('lit')
      this.face(holder.body, dt, FOLLOWER.light.turn)
    } else if (this.state === 'lit') this.enter('follow')
    return holder !== undefined
  }

  private isInBeam(player: Player) {
    return player.status === 'active' && this.sim.isLit(player) && gap(player.body, this.body) < BEAM.range && angleOff(player.body, player.yaw, this.body) < BEAM.angle && this.watching(player, this.body)
  }

  private shadow(dt: number, victim: Player) {
    this.crept += dt
    const creepSeconds = FOLLOWER.creepSeconds[this.pacing]
    if (this.crept > creepSeconds + FOLLOWER.patienceSeconds) return this.release()
    const place = findDoorstep(victim)
    const wanted = FOLLOWER.distance * Math.max(0, 1 - this.crept / creepSeconds)
    if (this.crept >= creepSeconds && this.isWithin(FOLLOWER.reach, victim)) return this.enter('reach')
    this.isStanding = this.away < wanted + (this.isStanding ? FOLLOWER.slack : 0)
    if (this.isStanding) this.face(place, dt, FOOT.turn)
    else this.approach(dt, place, FOLLOWER.nearest)
  }

  private isWithin(reach: number, victim: Player) {
    return gap(findDoorstep(victim), this.body) < reach && this.canTouch(victim)
  }

  private grasp(dt: number, victim: Player) {
    const place = findDoorstep(victim)
    this.approach(dt, place, FOLLOWER.nearest)
    if (this.stateTime < FOLLOWER.graspSeconds) return
    if (this.isWithin(FOLLOWER.graspReach, victim)) this.sim.capture(victim, 'caught', 'follower')
    this.release()
  }

  private approach(dt: number, place: Body, wanted: number) {
    if (gap(place, this.body) < wanted) this.face(place, dt, FOOT.turn)
    else if (this.follow(dt, FOLLOWER.pace)) this.moveCloser(dt, FOLLOWER.pace, place)
  }
}

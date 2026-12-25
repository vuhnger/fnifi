import { bearing, clamp, distance } from '../common/math.ts'
import { isWalkable } from '../map/nav.ts'
import { between, pick } from '../common/rng.ts'
import { EYE_STANDING, INVIGILATOR, hasInvigilator } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { GameEvent, InvigilatorState, InvigilatorView } from '../game/state.ts'
import { isSafe } from './stench.ts'
import { Walker, destinations, gap } from './walker.ts'
import type { Body } from '../map/world.ts'

type Act = Extract<GameEvent, { type: 'invigilator' }>['act']

const ROAM_SAMPLES = 8
const RETRY_SECONDS = 1

export class Invigilator extends Walker {
  state: InvigilatorState = 'absent'
  target: string | null = null
  private since = 0
  private pause = 0
  private interest = 0
  private heardAt = 0
  private checked: Body | null = null
  private besideSilent = 0
  private retryIn = 0

  protected get rushing() {
    return this.state === 'rush'
  }

  reset() {
    this.enter('absent')
    this.path = []
    this.target = null
    this.interest = this.besideSilent = this.retryIn = 0
    this.checked = null
  }

  private enter(state: InvigilatorState, pause = 0) {
    this.state = state
    this.since = 0
    this.pause = pause
    this.speed = 0
    if (state !== 'rush' && state !== 'strike') this.target = null
  }

  private announce(act: Act) {
    const { floor, x, z } = this.body
    this.sim.emit({ type: 'invigilator', act, floor, x, z })
  }

  private forTeam(numbers: readonly number[]) {
    return numbers[clamp(this.sim.players.size, 1, numbers.length) - 1]
  }

  private makerOf(source: Body) {
    return [...this.sim.players.values()].find((player) => player.body === source) ?? null
  }

  hear(source: Body, radius: number) {
    if (this.state === 'absent' || this.state === 'leave') return
    const reach = radius * this.forTeam(INVIGILATOR.hearing) * (source.floor === this.body.floor ? 1 : INVIGILATOR.throughFloor)
    const loudness = reach - distance(source, this.body)
    if (loudness <= 0) return
    const maker = this.makerOf(source)
    if (maker) this.besideSilent = 0
    if (this.state === 'strike') return this.track(maker)
    if (maker && this.reaches(maker, INVIGILATOR.raiseReach)) return this.raise(maker)
    if (!maker && this.checked && gap(source, this.checked) === 0) return
    if (this.state !== 'rush') {
      this.enter('rush')
      this.announce('heard')
    } else if (loudness < this.interest) return
    this.interest = loudness
    this.target = maker?.id ?? null
    if (!maker) this.checked = { ...source }
    this.travel(this.blurred(source))
  }

  private blurred(source: Body): Body {
    const blur = distance(source, this.body) * INVIGILATOR.blur
    const spot = { floor: source.floor, x: source.x + between(this.rng, -blur, blur), z: source.z + between(this.rng, -blur, blur) }
    return isWalkable(spot) ? spot : source
  }

  private track(maker: Player | null) {
    if (maker?.id !== this.target) return
    this.heardAt = this.since
    if (maker) this.travel(maker.body)
  }

  private get isAnyoneTaken() {
    return this.sim.surgeon.state === 'attack' || [...this.sim.players.values()].some(({ taken }) => taken !== null)
  }

  private reaches(player: Player, reach: number) {
    const isExposed = player.status === 'active' && this.sim.standing().includes(player) && !isSafe(player)
    return isExposed && !this.isAnyoneTaken && gap(player.body, this.body) < reach && this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING)
  }

  private raise(player: Player) {
    this.enter('strike')
    this.target = player.id
    this.heardAt = 0
    this.yaw = bearing(this.body, player.body)
    this.travel(player.body)
    this.announce('raise')
  }

  leave() {
    if (this.state === 'absent') return
    this.enter('leave')
    this.besideSilent = 0
    this.travel(this.hideout(INVIGILATOR.leaveDistance) ?? this.body)
  }

  update(dt: number) {
    this.since += dt
    this.speed = 0
    if (this.sim.finale || this.sim.hasTruce) return this.withdraw(dt)
    if (this.state === 'absent') return this.waitOutside(dt)
    if (this.loseHeart(dt)) return this.leave()
    if (this.state === 'roam') this.roam(dt)
    else if (this.state === 'listen') this.listen()
    else if (this.state === 'rush') this.rush(dt)
    else if (this.state === 'strike') this.strike(dt)
    else if (this.follow(dt, INVIGILATOR.leave) || this.since > INVIGILATOR.leaveSeconds) this.wander()
  }

  private withdraw(dt: number) {
    if (this.state === 'absent') return
    if (this.state !== 'leave') this.leave()
    this.follow(dt, INVIGILATOR.leave)
    if (!this.present().some((player) => this.watching(player, this.body))) this.reset()
  }

  private waitOutside(dt: number) {
    if (!hasInvigilator(this.sim.night) || this.sim.elapsed < this.forTeam(INVIGILATOR.arrivalSeconds)) return
    this.retryIn -= dt
    if (this.retryIn > 0) return
    this.retryIn = RETRY_SECONDS
    const place = this.hideout(INVIGILATOR.spawnDistance * 1.5)
    if (!place || this.playerDistance(place) < INVIGILATOR.spawnDistance) return
    this.body = place
    this.enter('listen', INVIGILATOR.listenSeconds[0])
    this.announce('arrival')
  }

  private loseHeart(dt: number) {
    const isBeside = this.sim.standing().some(({ body }) => gap(body, this.body) < INVIGILATOR.nearSilent)
    if (this.state === 'leave' || this.state === 'strike') return false
    this.besideSilent = isBeside ? this.besideSilent + dt : Math.max(0, this.besideSilent - dt)
    return this.besideSilent > INVIGILATOR.patienceSeconds
  }

  private wander() {
    this.enter('roam', between(this.rng, ...INVIGILATOR.strollSeconds))
    const goals = Array.from({ length: ROAM_SAMPLES }, () => this.pointIn(pick(this.rng, destinations)))
      .filter((point) => this.isOpen(point) && isWalkable(point))
      .map((point) => ({ point, cost: Math.abs(this.playerDistance(point) - INVIGILATOR.prowlDistance) }))
      .sort((a, b) => a.cost - b.cost)
    if (!goals.some(({ point }) => this.travel(point))) this.path = []
  }

  private roam(dt: number) {
    const hasArrived = this.follow(dt, INVIGILATOR.roam)
    if (hasArrived || this.since > this.pause) this.enter('listen', between(this.rng, ...INVIGILATOR.listenSeconds))
  }

  private listen() {
    if (this.since < this.pause) return
    if (this.step >= this.path.length) return this.wander()
    this.enter('roam', between(this.rng, ...INVIGILATOR.strollSeconds))
  }

  private rush(dt: number) {
    this.interest = Math.max(0, this.interest - INVIGILATOR.forgetPerSecond * dt)
    if (this.since < INVIGILATOR.startleSeconds) return
    if (this.follow(dt, INVIGILATOR.rush)) this.enter('listen', INVIGILATOR.searchSeconds)
  }

  private strike(dt: number) {
    const prey = this.sim.players.get(this.target ?? '')
    if (this.since < INVIGILATOR.windUp) {
      if (this.follow(dt, INVIGILATOR.rush) && this.goal) this.closeIn(dt, INVIGILATOR.rush, this.goal)
      return
    }
    const isHeard = this.since - this.heardAt < INVIGILATOR.noiseMemory
    const isCaught = prey !== undefined && isHeard && this.reaches(prey, INVIGILATOR.strikeReach)
    this.announce(isCaught ? 'hit' : 'miss')
    if (!isCaught) return this.enter('listen', INVIGILATOR.searchSeconds)
    this.leave()
    this.sim.capture(prey, 'caught', 'invigilator')
  }

  view(): InvigilatorView | null {
    if (this.state === 'absent') return null
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, target: this.target }
  }
}

import { lockers } from '../map/furniture/furniture.ts'
import { bearing, wrapAngle, distance } from '../common/math.ts'
import { walkableLine } from '../map/nav.ts'
import { between, pick } from '../common/rng.ts'
import { CAVA, DRUG_SECONDS, EYE_STANDING, SURGEON, TURNS, WOUND_SECONDS, type ThrownKind, weaponRules, weaponCount } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import { type GameEvent, type SurgeonState, type SurgeonView, type SurgeonWeapon, isUnharmed, surgeonWeapons } from '../game/state.ts'
import { isAlone } from '../game/pacing.ts'
import { inFrontOf } from '../player/hiding.ts'
import { isSafe } from './stench.ts'
import { FOOT, Walker, gap } from './walker.ts'
import type { Body } from '../map/world.ts'

type Act = Extract<GameEvent, { type: 'surgeon' }>['act']

const REPATH_SECONDS = 0.35
const FLANK_ANGLES = [1.6, 2.2, -1.6, -2.2]

export class Surgeon extends Walker {
  state: SurgeonState = 'absent'
  weapon: SurgeonWeapon = 'knife'
  private weapons: SurgeonWeapon[] = [...surgeonWeapons]
  private target: string | null = null
  private since = 0
  private returnIn = Infinity
  private switchIn = 0
  private repathIn = 0
  private chargeIn = 0
  private stunSeconds = 0
  private hasStruck = false
  private chased = 0
  private isApparition = false
  private operation: (() => void) | null = null
  private knownHider: string | null = null
  private readonly hiddenFor = new Map<string, number>()

  protected get rushing() {
    return this.state === 'hunt' || this.state === 'charge'
  }

  reset() {
    this.enter('absent')
    this.wounds = 0
    this.rearm()
    this.target = null
    this.returnIn = Infinity
    this.isApparition = false
    this.operation = null
    this.knownHider = null
    this.hiddenFor.clear()
  }

  comeIn(seconds: number) {
    this.returnIn = seconds
  }

  rearm() {
    this.weapons = Array.from({ length: weaponCount(this.sim.players.size) }, (_, i) => surgeonWeapons[i % surgeonWeapons.length])
    return this.weapons.length
  }

  get armament() {
    return this.weapons.length
  }

  get isExposed() {
    return this.state === 'charge' || (this.state === 'attack' && !this.hasStruck)
  }

  get prey() {
    return this.rushing || this.state === 'attack' ? this.target : null
  }

  private mayTake(player: Player) {
    return !isSafe(player) && this.mayHunt(player)
  }

  private mayHunt(player: Player) {
    return this.sim.turns.allows('surgeon', player)
  }

  get canOperate() {
    return this.operation === null && !this.isApparition && ['stalk', 'hunt', 'charge', 'vanish'].includes(this.state)
  }

  operate(whenDone: () => void) {
    this.operation = whenDone
    this.target = null
    this.announce('scream')
    this.enter('hunt')
  }

  private enter(state: SurgeonState) {
    this.state = state
    this.since = 0
    this.speed = 0
    this.repathIn = 0
  }

  private announce(act: Act) {
    const { floor, x, z } = this.body
    this.sim.emit({ type: 'surgeon', act, weapon: this.weapon, floor, x, z })
  }

  private get quarry() {
    const player = this.sim.players.get(this.target ?? '')
    return player && isUnharmed(player) ? player : null
  }

  private chooseTarget() {
    const everyone = this.sim.standing()
    const free = everyone.filter((player) => this.mayHunt(player))
    const standing = free.length > 0 ? free : everyone
    const others = standing.filter((player) => player.id !== this.target && player.status === 'active')
    const pool = others.length > 0 ? others : standing
    const cost = (player: Player) => (gap(player.body, this.body) === Infinity ? SURGEON.floorCost : gap(player.body, this.body)) * between(this.rng, 0.6, 1.4) - (player.held ? SURGEON.heldAppeal : 0) + this.companyCost(player)
    this.target = pool.map((player) => ({ id: player.id, cost: cost(player) })).sort((a, b) => a.cost - b.cost)[0]?.id ?? null
    this.switchIn = between(this.rng, ...SURGEON.switchSeconds)
  }

  private companyCost({ body }: Player) {
    const isGuarded = this.sim.turns.isShared && !isAlone(body, this.sim.standing().map((player) => player.body))
    return isGuarded ? TURNS.companyCost : 0
  }

  private isWatched() {
    return this.sim.standing().some((player) => this.watching(player, this.body))
  }

  private canSee(player: Player) {
    return player.status === 'active' && gap(this.body, player.body) < SURGEON.sight && this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING)
  }

  glimpse() {
    const place = this.hideout(SURGEON.glimpseDistance)
    if (this.state !== 'absent' || !place) return
    this.body = place
    this.isApparition = true
    this.target = this.nearestTo(place)?.id ?? null
    this.enter('stalk')
  }

  hear(source: Body, radius: number) {
    if (this.isApparition || this.state !== 'stalk' || gap(this.body, source) > radius * SURGEON.hearing) return
    const noisy = this.nearestTo(source)
    if (noisy && !this.mayHunt(noisy)) return
    this.target = noisy?.id ?? this.target
    this.hunt()
  }

  sawHide(player: Player) {
    if (this.target === player.id && this.state !== 'absent' && gap(this.body, player.body) < SURGEON.sight && this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING)) this.knownHider = player.id
  }

  strikeBack(thrower: string, kind: ThrownKind) {
    if (this.state === 'absent' || this.isApparition) return false
    this.operation = null
    const isDisarmed = this.isExposed && kind !== 'printed'
    if (isDisarmed) {
      this.announce('disarmed')
      this.weapons.splice(this.weapons.indexOf(this.weapon), 1)
    } else {
      this.target = thrower
      this.switchIn = SURGEON.switchSeconds[1]
    }
    if (kind === 'cava') this.cripple()
    this.stun(kind === 'cava' ? CAVA.stunSeconds : isDisarmed ? SURGEON.disarmedSeconds : SURGEON.staggerSeconds)
    return true
  }

  private stun(seconds: number) {
    this.enter('stunned')
    this.stunSeconds = seconds
  }

  withdraw() {
    if (this.state === 'absent') return
    this.operation = null
    this.enter('retreat')
    this.travel(this.hideout(SURGEON.withdrawDistance) ?? this.body)
  }

  update(dt: number) {
    this.trackHiders(dt)
    this.since += dt
    this.switchIn -= dt
    this.chargeIn -= dt
    this.chased = this.prey === null ? 0 : this.chased + dt
    if (this.state === 'absent') this.waitOutside(dt)
    else if (this.isApparition) this.haunt()
    else if (this.operation) this.treat(dt, this.operation)
    else if (this.state === 'stalk') this.stalk(dt)
    else if (this.state === 'hunt') this.pursue(dt)
    else if (this.state === 'charge') this.charge(dt)
    else if (this.state === 'attack') this.attack(dt)
    else if (this.state === 'set-trap') this.setTrap()
    else if (this.state === 'stunned') this.recover()
    else this.leave(dt)
  }

  private treat(dt: number, whenDone: () => void) {
    const { monster } = this.sim
    if (monster.state !== 'stunned') return this.withdraw()
    if (this.state === 'attack') {
      if (this.since < weaponRules[this.weapon].windUp) return
      this.announce('hit')
      monster.cripple()
      monster.recoil()
      whenDone()
      return this.withdraw()
    }
    if (gap(this.body, monster.body) < SURGEON.operateReach) {
      this.yaw = bearing(this.body, monster.body)
      return this.windUp()
    }
    this.head(dt, monster.body, SURGEON.operateRun)
  }

  private head(dt: number, goal: Body, speed: number) {
    this.repathIn -= dt
    if (this.repathIn <= 0) {
      this.repathIn = REPATH_SECONDS
      this.travel(goal)
    }
    return this.follow(dt, speed)
  }

  private trackHiders(dt: number) {
    for (const { id, status } of this.sim.players.values()) this.hiddenFor.set(id, status === 'hidden' ? (this.hiddenFor.get(id) ?? 0) + dt : 0)
    if (this.knownHider && this.sim.players.get(this.knownHider)?.status !== 'hidden') this.knownHider = null
  }

  private haunt() {
    const { quarry } = this
    if (quarry) this.yaw = Math.atan2(quarry.body.x - this.body.x, quarry.body.z - this.body.z)
    const isClose = this.sim.standing().some((player) => gap(player.body, this.body) < SURGEON.glimpseNearest)
    if (!isClose && this.since < SURGEON.glimpseSeconds) return
    if (isClose || !this.isWatched()) this.reset()
  }

  private waitOutside(dt: number) {
    this.returnIn -= dt
    if (this.returnIn > 0 || this.sim.standing().length === 0) return
    this.returnIn = Infinity
    this.chooseTarget()
    const trapSpot = this.sim.traps.armed < SURGEON.armedTraps && this.rng() < SURGEON.trapChance ? this.sim.traps.busiestSpot() : null
    const place = trapSpot?.body ?? this.hideout(SURGEON.returnDistance)
    if (!place) return this.comeIn(1)
    this.body = { ...place }
    if (trapSpot) this.yaw = trapSpot.yaw
    this.enter(trapSpot ? 'set-trap' : 'stalk')
  }

  private setTrap() {
    if (this.since < SURGEON.trapSeconds) return
    this.sim.traps.lay(this.body, this.yaw)
    this.enter('stalk')
  }

  private stalk(dt: number) {
    const { quarry } = this
    if (!quarry || (this.switchIn <= 0 && !this.mayHunt(quarry))) return this.chooseTarget()
    if (this.mayHunt(quarry) && (this.since > SURGEON.stalkSeconds || (this.since > SURGEON.noticeSeconds && this.canSee(quarry)))) return this.hunt()
    this.repathIn -= dt
    if (this.repathIn <= 0) {
      this.repathIn = SURGEON.flankSeconds
      this.travel(this.flankOf(quarry))
    }
    this.follow(dt, SURGEON.stalk)
  }

  private get huntSpeed() {
    return SURGEON.hunt + SURGEON.huntPerTeammate * (this.sim.players.size - 1)
  }

  private flankOf({ body, yaw }: Player): Body {
    const spots = FLANK_ANGLES.map((angle) => ({ floor: body.floor, ...this.sim.world.reach(body.floor, body, yaw + angle, SURGEON.flankDistance) }))
    return spots.sort((a, b) => distance(b, body) - distance(a, body))[0]
  }

  private hunt() {
    if (this.quarry && !this.mayHunt(this.quarry)) return this.vanish()
    if (this.state !== 'charge') this.announce('scream')
    const others = this.weapons.filter((weapon) => weapon !== this.weapon)
    this.weapon = pick(this.rng, others.length > 0 ? others : surgeonWeapons)
    this.enter('hunt')
  }

  private pursue(dt: number) {
    if (this.switchIn <= 0) this.chooseTarget()
    const { quarry } = this
    if (!quarry || !this.mayHunt(quarry)) return this.vanish()
    if (this.since > SURGEON.huntSeconds || (this.sim.turns.isShared && this.chased > TURNS.chaseSeconds)) return this.vanish()
    if (quarry.status === 'hidden' && !this.knowsHider(quarry)) return this.lose(quarry)
    if (gap(this.body, quarry.body) < weaponRules[this.weapon].reach * SURGEON.commitShare && this.reaches(quarry)) return this.windUp()
    if (this.canCharge(quarry)) {
      this.enter('charge')
      return this.announce('charge')
    }
    if (this.head(dt, this.doorstepOf(quarry), this.huntSpeed) && quarry.status === 'active') this.closeIn(dt, this.huntSpeed, quarry.body)
  }

  private lose(quarry: Player) {
    if (this.sim.standing().some((player) => player.status === 'active' && player !== quarry && this.mayHunt(player))) return this.chooseTarget()
    if (this.rng() < SURGEON.searchChance) this.knownHider = quarry.id
    else this.vanish()
  }

  private doorstepOf(player: Player): Body {
    return player.locker === null ? player.body : inFrontOf(lockers[player.locker])
  }

  private knowsHider(player: Player) {
    if ((this.hiddenFor.get(player.id) ?? 0) > SURGEON.patienceSeconds) this.knownHider = player.id
    return this.knownHider === player.id
  }

  private canCharge(quarry: Player) {
    const distance = gap(this.body, quarry.body)
    return this.chargeIn <= 0 && !isSafe(quarry) && distance > SURGEON.chargeFrom[0] && distance < SURGEON.chargeFrom[1] && this.canSee(quarry) && walkableLine(this.body.floor, this.body, quarry.body)
  }

  private face(player: Player, dt: number, rate: number) {
    const error = wrapAngle(Math.atan2(player.body.x - this.body.x, player.body.z - this.body.z) - this.yaw)
    this.yaw = wrapAngle(this.yaw + Math.max(-rate * dt, Math.min(rate * dt, error)))
  }

  private charge(dt: number) {
    const { quarry } = this
    this.chargeIn = SURGEON.chargeRest / this.sim.standing().length
    if (this.since < SURGEON.chargeWarning) {
      if (quarry) this.face(quarry, dt, 9)
      return
    }
    if (quarry && gap(this.body, quarry.body) < weaponRules[this.weapon].reach * SURGEON.commitShare) return this.windUp()
    if (this.since > SURGEON.chargeWarning + SURGEON.chargeSeconds) return this.hunt()
    if (quarry) this.face(quarry, dt, SURGEON.chargeTurn)
    const distance = SURGEON.charge * dt
    const progress = this.press(distance)
    this.speed = progress / dt
    if (progress > distance * 0.3) return
    this.announce('crash')
    this.stun(SURGEON.stunSeconds)
  }

  private press(distance: number) {
    const { x, z } = this.body
    this.body = this.moved(this.yaw, distance, FOOT.radius)
    return Math.hypot(this.body.x - x, this.body.z - z)
  }

  private windUp() {
    this.enter('attack')
    this.hasStruck = false
    this.announce('wind-up')
  }

  private reaches(player: Player) {
    const { reach } = weaponRules[this.weapon]
    if (player.status === 'hidden') return this.knownHider === player.id && this.mayHunt(player) && gap(this.body, this.doorstepOf(player)) < reach
    return player.status === 'active' && this.mayTake(player) && gap(this.body, player.body) < reach && this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING)
  }

  private attack(dt: number) {
    const { windUp, recover } = weaponRules[this.weapon]
    if (this.since < windUp) {
      if (this.quarry) this.face(this.quarry, dt, SURGEON.aimTurn)
      if (this.quarry && gap(this.body, this.quarry.body) > SURGEON.nearest) this.press(SURGEON.lunge * dt)
      return
    }
    if (!this.hasStruck) this.strike()
    if (this.state === 'attack' && this.since > windUp + recover) this.hunt()
  }

  private strike() {
    this.hasStruck = true
    const { arc } = weaponRules[this.weapon]
    const isInArc = ({ body }: Player) => Math.abs(wrapAngle(Math.atan2(body.x - this.body.x, body.z - this.body.z) - this.yaw)) < arc
    const victims = [...this.sim.players.values()].filter((player) => this.reaches(player) && (player.status === 'hidden' || isInArc(player)))
    this.announce(victims.length > 0 ? 'hit' : 'miss')
    for (const victim of victims) if (this.mayHunt(victim)) this.wound(victim)
  }

  private wound(player: Player) {
    if (this.weapon === 'syringe') {
      player.drugged = DRUG_SECONDS
      return
    }
    if (this.weapon === 'knife' && player.wounded <= 0) {
      player.wounded = WOUND_SECONDS
      return
    }
    this.sim.capture(player, 'caught', 'surgeon')
    if (this.sim.standing().length === 0) return this.withdraw()
    this.chooseTarget()
    this.hunt()
  }

  private recover() {
    if (this.since < this.stunSeconds) return
    if (this.stunSeconds === SURGEON.staggerSeconds) return this.hunt()
    const { target } = this
    this.chooseTarget()
    if (this.target === target) this.vanish()
    else this.hunt()
  }

  private vanish() {
    this.enter('vanish')
    this.travel(this.hideout(SURGEON.withdrawDistance) ?? this.body)
  }

  private leave(dt: number) {
    const hasArrived = this.follow(dt, this.huntSpeed)
    const isGone = this.since > SURGEON.leaveSeconds && !this.isWatched()
    if (!isGone && !(hasArrived && this.since > SURGEON.leaveLimit)) return
    const isResting = this.state === 'retreat'
    this.enter('absent')
    this.announce('vanish')
    this.comeIn(between(this.rng, ...(isResting ? SURGEON.restSeconds : SURGEON.goneSeconds)))
  }

  view(): SurgeonView | null {
    if (this.state === 'absent') return null
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, weapon: this.weapon, target: this.target }
  }
}

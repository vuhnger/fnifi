import { angleOff, bearing, distance } from '../common/math.ts'
import { walkableLine } from '../map/grid.ts'
import { between, pick } from '../common/rng.ts'
import { nightOn } from '../game/nights.ts'
import { DRUG_SECONDS, SURGEON, TURNS, WOUND_SECONDS, type ThrownKind, weaponRules, weaponCount } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import { type EventOf, type SurgeonState, type SurgeonView, type SurgeonWeapon, isUnharmed, surgeonWeapons } from '../game/state.ts'
import { isAlone } from '../game/pacing.ts'
import { findDoorstep } from '../player/hiding.ts'
import { findEntrance } from './entrances.ts'
import { isSafe } from './stench.ts'
import { FOOT, Walker } from './walker.ts'
import { type Body, gap } from '../map/world.ts'

type Act = EventOf<'surgeon'>['act']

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
  private chargeIn = 0
  private stunSeconds = 0
  private hasStruck = false
  private struckFor: [number, number] | null = null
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
    this.lastEntrance = null
    this.struckFor = null
    this.rearm()
    this.target = null
    this.returnIn = Infinity
    this.isApparition = false
    this.operation = null
    this.knownHider = null
    this.hiddenFor.clear()
  }

  scheduleReturn(seconds: number) {
    this.returnIn = seconds
  }

  rearm() {
    this.weapons = Array.from({ length: weaponCount(this.sim.players.size) + nightOn(this.sim.night).extraRounds }, (_, i) => surgeonWeapons[i % surgeonWeapons.length])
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
    return this.operation === null && !this.isApparition && !this.struckFor && ['stalk', 'hunt', 'charge', 'vanish'].includes(this.state)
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
    return !this.isUnseenAt(this.body, this.sim.standing())
  }

  private canSee(player: Player) {
    return player.status === 'active' && this.hasClearLine(player.body, SURGEON.sight)
  }

  glimpse() {
    const place = this.hideout(SURGEON.glimpseDistance, Infinity)
    if (this.state !== 'absent' || !place) return
    this.body = place
    this.isApparition = true
    this.target = this.findNearestPlayer(place)?.id ?? null
    this.enter('stalk')
  }

  hear(source: Body, radius: number) {
    if (this.isApparition || this.state !== 'stalk' || gap(this.body, source) > this.loudness(source, radius) * SURGEON.hearing) return
    const noisy = this.findNearestPlayer(source)
    if (noisy && !this.mayHunt(noisy)) return
    this.target = noisy?.id ?? this.target
    this.hunt()
  }

  sawHide(player: Player) {
    if (this.target === player.id && this.state !== 'absent' && this.hasClearLine(player.body, SURGEON.sight)) this.knownHider = player.id
  }

  strikeBack(thrower: string, kind: ThrownKind) {
    if (this.state === 'absent' || this.isApparition) return false
    if (kind === 'cava') this.cripple()
    if (this.struckFor) return true
    this.operation = null
    const isDisarmed = this.isExposed && kind !== 'printed'
    if (isDisarmed) {
      this.announce('disarmed')
      this.weapons.splice(this.weapons.indexOf(this.weapon), 1)
    }
    this.target = thrower
    this.struckFor = SURGEON.struckSeconds[this.sim.players.size === 1 ? 'alone' : 'together'][kind === 'cava' ? 'cava' : 'bottle']
    this.stun(SURGEON.flinchSeconds)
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
    if (this.isRepathDue(dt, REPATH_SECONDS)) this.travel(goal)
    return this.follow(dt, speed)
  }

  private trackHiders(dt: number) {
    for (const { id, status } of this.sim.players.values()) this.hiddenFor.set(id, status === 'hidden' ? (this.hiddenFor.get(id) ?? 0) + dt : 0)
    if (this.knownHider && this.sim.players.get(this.knownHider)?.status !== 'hidden') this.knownHider = null
  }

  private haunt() {
    const { quarry } = this
    if (quarry) this.yaw = bearing(this.body, quarry.body)
    const isClose = this.sim.standing().some((player) => gap(player.body, this.body) < SURGEON.glimpseNearest)
    if (!isClose && this.since < SURGEON.glimpseSeconds) return
    if (isClose || !this.isWatched()) this.reset()
  }

  private waitOutside(dt: number) {
    this.returnIn -= dt
    if (this.returnIn > 0 || this.sim.standing().length === 0) return
    this.returnIn = Infinity
    if (this.struckFor && this.quarry) return this.ambush(this.quarry)
    this.chooseTarget()
    const trapSpot = this.sim.traps.armed < SURGEON.armedTraps && this.rng() < SURGEON.trapChance ? this.sim.traps.busiestSpot() : null
    const place = trapSpot?.body ?? this.hideout(SURGEON.returnDistance)
    if (!place) return this.scheduleReturn(1)
    this.body = { ...place }
    if (trapSpot) this.yaw = trapSpot.yaw
    this.struckFor = null
    this.enter(trapSpot ? 'set-trap' : 'stalk')
  }

  private ambush(quarry: Player) {
    const entrance = findEntrance(this.sim, this, this.rng, quarry)
    const place = entrance?.hideout ?? this.hideout(SURGEON.returnDistance)
    if (!place) return this.scheduleReturn(1)
    this.lastEntrance = entrance?.door.id ?? null
    this.struckFor = null
    this.body = { ...place }
    this.enter('stalk')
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
    if (this.isRepathDue(dt, SURGEON.flankSeconds)) this.travel(this.findFlank(quarry))
    this.follow(dt, SURGEON.stalk)
  }

  private get huntSpeed() {
    return SURGEON.hunt + SURGEON.huntPerTeammate * (this.sim.players.size - 1)
  }

  private findFlank({ body, yaw }: Player): Body {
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
    if (this.head(dt, findDoorstep(quarry), this.huntSpeed) && quarry.status === 'active') this.moveCloser(dt, this.huntSpeed, quarry.body)
  }

  private lose(quarry: Player) {
    if (this.sim.standing().some((player) => player.status === 'active' && player !== quarry && this.mayHunt(player))) return this.chooseTarget()
    if (this.rng() < SURGEON.searchChance) this.knownHider = quarry.id
    else this.vanish()
  }

  private knowsHider(player: Player) {
    if ((this.hiddenFor.get(player.id) ?? 0) > SURGEON.patienceSeconds) this.knownHider = player.id
    return this.knownHider === player.id
  }

  private canCharge(quarry: Player) {
    const distance = gap(this.body, quarry.body)
    return this.chargeIn <= 0 && !isSafe(quarry) && distance > SURGEON.chargeFrom[0] && distance < SURGEON.chargeFrom[1] && this.canSee(quarry) && walkableLine(this.body.floor, this.body, quarry.body)
  }

  private charge(dt: number) {
    const { quarry } = this
    this.chargeIn = SURGEON.chargeRest / this.sim.standing().length
    if (this.since < SURGEON.chargeWarning) {
      if (quarry) this.face(quarry.body, dt, 9)
      return
    }
    if (quarry && gap(this.body, quarry.body) < weaponRules[this.weapon].reach * SURGEON.commitShare) return this.windUp()
    if (this.since > SURGEON.chargeWarning + SURGEON.chargeSeconds) return this.hunt()
    if (quarry) this.face(quarry.body, dt, SURGEON.chargeTurn)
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
    if (!this.canTouch(player)) return false
    if (player.status === 'hidden') return this.knownHider === player.id && this.mayHunt(player) && gap(this.body, findDoorstep(player)) < reach
    return player.status === 'active' && this.mayTake(player) && this.hasClearLine(player.body, reach)
  }

  private attack(dt: number) {
    const { windUp, recover } = weaponRules[this.weapon]
    if (this.since < windUp) {
      if (this.quarry) this.face(this.quarry.body, dt, SURGEON.aimTurn)
      if (this.quarry && gap(this.body, this.quarry.body) > SURGEON.nearest) this.press(SURGEON.lunge * dt)
      return
    }
    if (!this.hasStruck) this.strike()
    if (this.state === 'attack' && this.since > windUp + recover) this.hunt()
  }

  private strike() {
    this.hasStruck = true
    const { arc } = weaponRules[this.weapon]
    const isInArc = ({ body }: Player) => angleOff(this.body, this.yaw, body) < arc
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
    if (this.struckFor) return this.dash()
    const { target } = this
    this.chooseTarget()
    if (this.target === target) this.vanish()
    else this.hunt()
  }

  private vanish() {
    this.enter('vanish')
    this.travel(this.hideout(SURGEON.withdrawDistance) ?? this.body)
  }

  private dash() {
    this.enter('vanish')
    if (!this.runAway()) this.path = []
  }

  private leave(dt: number) {
    const hasArrived = this.follow(dt, this.struckFor ? SURGEON.dash : this.huntSpeed)
    if (!this.isGone(hasArrived)) return
    const isResting = this.state === 'retreat'
    this.enter('absent')
    this.announce('vanish')
    this.scheduleReturn(between(this.rng, ...(isResting ? SURGEON.restSeconds : this.struckFor ?? SURGEON.goneSeconds)))
  }

  private isGone(hasArrived: boolean) {
    if (this.struckFor) return hasArrived || this.since > SURGEON.dashSeconds || !this.isWatched()
    return (hasArrived && this.since > SURGEON.leaveLimit) || (this.since > SURGEON.leaveSeconds && !this.isWatched())
  }

  view(): SurgeonView | null {
    if (this.state === 'absent') return null
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, weapon: this.weapon, target: this.target }
  }
}

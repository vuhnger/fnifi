import { type Opening, CEILING_HEIGHT, EXIT, INWARD_YAW, doors, insideExit, passages, roomAt, stairAt } from '../map/building.ts'
import { clingable } from './climbing.ts'
import { Crawler, HANGING, HUNTING, ROAMING, SEARCHING, measureCling, landingUnder, getSpot } from './crawler.ts'
import { bodyOn, perchAbove } from '../map/crawlways.ts'
import type { Side, Spot } from '../map/surfaces.ts'
import { gallopStart } from './gallop.ts'
import type { Entrance } from './entrances.ts'
import { type Form, Shifter, breeds, gaits } from './forms.ts'
import { lockers } from '../map/furniture/furniture.ts'
import { type Point, angleOff, bearing, clamp, closest, distance, pointAhead, wrapAngle } from '../common/math.ts'
import { doorAt } from '../map/grid.ts'
import { type Rng, between, createRng, pick } from '../common/rng.ts'
import { type NightRules, hasDanger } from '../game/nights.ts'
import { AMBUSH, ANGER, COMPANY_SECONDS, DRAG, EYE_STANDING, LATE, PARKING, RAGE, STALK, THEFT, WARNING_SECONDS, enrage, isBottle, latenessAt } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { MonsterState, MonsterView } from '../game/state.ts'
import { type Body, canRide, gap } from '../map/world.ts'
import { DOOR_HEIGHT } from '../map/shapes.ts'
import { isSafe } from './stench.ts'
import { FOOT, LOOK_AHEAD, MOUNT_SECONDS, WATCH_RANGE, Walker, destinations, travelCost } from './walker.ts'

const STUN_SECONDS = 3
const CATCH = { foot: 0.95, bike: 1.15 }
const HEARING_THROUGH_FLOOR = 0.45
const OFFSCREEN_BIKE_SECONDS = 0.3
const RIDE_STEPS = { calm: 16, chase: 34 }
const RIDE_STATES = ['search', 'patrol', 'investigate', 'retreat', 'chase']
const DOOR_EASE = 0.6
const TURNING = 0.2
const RISE_SECONDS = 0.6
const DROP_SECONDS = 0.35
const SCUTTLE_SECONDS = 1.2
const GRACE_SECONDS = 1.5
const POUNCE = 4.5
const RUN_UP = 9
const WALKING_SECONDS = 4
const FACING = 1.2
const DARK_SIGHT = 18
const PRESENCE = 6
const SATED_SECONDS = 30
const SCENT_SECONDS = 2
const REPATH_SECONDS = 0.3
const MUTTER_SECONDS = [45, 90] as const
const CHECK_SHARE = 0.5
const DECOY_REACH = 24
const COMPANY = 14
const SEEKING = { pace: 0.8, repathSeconds: 1.5 }
const CLOSEST_PATROL = 5
const FARTHER_PATROL = 35
const AWAY_SECONDS = 12

type Grip = 'none' | 'rise' | 'ceiling' | 'drop' | 'floor' | 'perch'

function fromOpening({ x, z, alongX, width }: Opening, spot: Point) {
  const along = Math.abs(alongX ? spot.x - x : spot.z - z)
  const through = Math.abs(alongX ? spot.z - z : spot.x - x)
  return Math.hypot(through, Math.max(0, along - width / 2))
}

const getLockerFront = (locker: (typeof lockers)[number]): Body => ({ floor: locker.floor, ...pointAhead(locker, locker.yaw, 0.8) })

export class Monster extends Walker {
  state: MonsterState = 'absent'
  bike: Body & { yaw: number } = { ...EXIT, yaw: INWARD_YAW }
  target: string | null = null
  menace = 0
  private apart = 0
  private isSeeking = false
  cling = -1
  isPeering = false

  private grip: Grip = 'none'
  private gripTime = 0
  private gripLeft = 0
  private fallFrom = 0
  private grace = 0
  private slip = 0
  private climbRest = 0
  private warpRest = 0
  private slipRest = 0
  private pause = 0
  private restLeft = 0
  private stateTime = 0
  private stunnedFor = 0
  private unseen = 0
  private lastSeen: Body | null = null
  private bikeLost = 0
  private knownLocker: number | null = null
  private searchLeft = 0
  private visited = new Set<number>()
  private muttering = 8
  private fury = 0
  private lured: Body | null = null
  private captive = false
  private wanted: Body | null = null
  private thief: Player | null = null
  private hunted: Player | null = null
  private comeBack: (() => void) | null = null
  private isStaged = false
  private parkedLeft = 0
  private parkRest = 0
  private readonly awareness = new Map<string, number>()
  private readonly shifter: Shifter
  private readonly crawler = new Crawler()
  private walkingLeft = 0
  private quarry: { player: Player; distance: number } | null = null
  private isScaling = false
  private gallopFrom = Infinity

  constructor(sim: Simulation, rng: Rng, seed: number) {
    super(sim, rng)
    this.shifter = new Shifter(createRng((seed ^ 0x2f0f5) >>> 0))
  }

  get form() {
    return this.shifter.form
  }

  protected get rushing() {
    return this.state === 'chase' || this.state === 'bolt' || this.lured !== null || this.wanted !== null
  }

  private get isEntranced() {
    return this.captive || this.isPeering || this.lured !== null || this.hunted !== null || this.state === 'drag'
  }

  private get isSilent() {
    return this.hunted !== null && this.pause > 0
  }

  get prey() {
    return this.state === 'chase' || this.state === 'attack' ? this.target : null
  }

  private mayTake(player: Player) {
    return !isSafe(player) && this.sim.turns.allows('monster', player)
  }

  private get isBold() {
    return hasDanger(this.sim.night, 'bold')
  }

  private get rules(): NightRules {
    return enrage(this.sim.rules, this.anger)
  }

  private get isGalloping() {
    const { floor, x, z } = this.body
    return this.state === 'chase' && this.sim.elapsed >= this.gallopFrom && this.form === 'man' && this.grip === 'none' && !this.riding && !stairAt(floor, x, z)
  }

  view(): MonsterView {
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, riding: this.riding, target: this.target, cling: this.cling, berserk: this.hunted !== null && !this.isSilent, form: this.form, ...(this.isGalloping ? { isGalloping: true } : {}), ...(gaits[this.form].scales ? { side: this.crawler.side, breed: this.shifter.breed ?? breeds[0] } : {}) }
  }

  arrive() {
    if (this.sim.hasTruce) {
      this.comeBack = () => this.arrive()
      return
    }
    this.body = insideExit(1)
    this.yaw = INWARD_YAW
    this.riding = true
    this.bike = { ...this.body, yaw: this.yaw }
    this.enter('patrol')
    this.stand()
    this.climbRest = 12
    this.warpRest = 20
    this.sim.emit({ type: 'arrival' })
  }

  reset() {
    this.enter('absent')
    this.shifter.reset()
    this.stand()
    this.grace = 0
    this.slip = 0
    this.climbRest = 0
    this.warpRest = 0
    this.slipRest = 0
    this.lastEntrance = null
    this.body = { ...EXIT }
    this.bike = { ...EXIT, yaw: INWARD_YAW }
    this.riding = false
    this.speed = 0
    this.drag = 1
    this.wounds = 0
    this.lured = null
    this.captive = false
    this.comeBack = null
    this.isStaged = false
    this.demand(null, null)
    this.hunted = null
    this.parkedLeft = 0
    this.parkRest = 0
    this.target = null
    this.menace = 0
    this.apart = 0
    this.fury = 0
    this.restLeft = 0
    this.stuck = 0
    this.lastSeen = null
    this.knownLocker = null
    this.awareness.clear()
  }

  place(body: Body, riding: boolean) {
    this.body = { ...body }
    this.riding = riding
    this.bike = { ...body, yaw: this.yaw }
    this.stand()
    this.enter('patrol')
  }

  private enter(state: MonsterState) {
    this.state = state
    this.isPeering = this.isSeeking = false
    this.stateTime = 0
    this.path = []
    this.step = 0
    this.goal = null
    this.pause = 0
    this.repathIn = 0
    this.doorTimer = 0
  }

  hear(source: Body, radius: number) {
    if (this.isEntranced || this.wanted || this.state === 'absent' || this.state === 'chase' || this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat' || this.state === 'bolt') return
    if (this.state === 'stalk' && this.quarry && gap(this.quarry.player.body, source) < PRESENCE) return
    const away = distance(source, this.body)
    const reach = this.loudness(source, radius) * this.rules.hearing * (source.floor === this.body.floor ? 1 : HEARING_THROUGH_FLOOR)
    if (away > reach) return
    if (this.state === 'investigate' && this.goal && gap(this.goal, source) < 4) return
    this.enter('investigate')
    this.travel(this.blurred(source, away * 0.12))
    if (!this.aloft) this.sim.emit({ type: 'voice', line: 'hear' })
  }

  distract(spot: Body) {
    if (this.state === 'chase' && this.unseen > 0 && gap(this.body, spot) < DECOY_REACH) this.beginSearch(this.body)
  }

  investigate(spot: Body) {
    if (this.state !== 'patrol' && this.state !== 'idle') return
    this.enter('investigate')
    this.travel(spot)
  }

  sate() {
    this.menace = 1
    this.climbRest = Math.max(this.climbRest, SATED_SECONDS)
    this.warpRest = Math.max(this.warpRest, SATED_SECONDS)
    if (!this.captive && this.state !== 'absent' && this.state !== 'attack' && this.state !== 'drag') this.retreat()
  }

  stun(seconds: number = this.hunted ? THEFT.stunSeconds : STUN_SECONDS) {
    if (this.captive || this.state === 'absent') return
    this.stunnedFor = Math.max(seconds, this.state === 'stunned' ? this.stunnedFor - this.stateTime : 0)
    this.letGo()
    this.dismount()
    this.enter('stunned')
    this.fury = 6
    this.sim.emit({ type: 'voice', line: 'rage' })
  }

  alert(player: Player) {
    if (this.isEntranced || this.state === 'absent' || this.state === 'attack' || this.state === 'stunned') return
    if (this.sim.turns.allows('monster', player)) this.chase(player)
  }

  summon() {
    if (this.state === 'absent') this.place(this.hideout(45) ?? insideExit(1), false)
    this.retreat()
  }

  get isCalm() {
    return !this.isEntranced && !this.wanted && ['absent', 'patrol', 'idle', 'investigate', 'search', 'retreat'].includes(this.state)
  }

  pose(body: Body, yaw: number, speed: number, state: 'patrol' | 'attack' | 'drag') {
    if (!this.isStaged) this.vanish()
    this.isStaged = true
    this.body = { ...body }
    this.yaw = yaw
    this.speed = speed
    this.state = state
  }

  vanish() {
    if (this.state !== 'absent' && !this.isStaged) this.comeBack = () => this.summon()
    this.isStaged = false
    this.leave()
  }

  private keepAway(dt: number) {
    if (this.state !== 'retreat') {
      this.letGo()
      this.retreat()
    }
    this.follow(dt, this.rules.run)
    this.hold(dt)
    if (this.stateTime > AWAY_SECONDS || this.isUnseenAt(this.body, this.present())) this.vanish()
  }

  hide() {
    if (!this.isUnseenAt(this.body, this.sim.standing())) return false
    this.leave()
    return true
  }

  private leave() {
    this.dismount()
    this.stand()
    this.enter('absent')
    this.target = null
    this.awareness.clear()
  }

  private returnFromTruce() {
    const { comeBack } = this
    this.comeBack = null
    comeBack?.()
  }

  provoke() {
    const prey = this.findNearestPlayer(this.body)
    if (prey) this.alert(prey)
  }

  lure(spot: Body | null) {
    this.lured = spot
    if (this.state !== 'investigate') return
    if (spot) this.enter('idle')
    else this.beginSearch(this.body)
  }

  get canReclaim() {
    return this.grip !== 'drop' && !['attack', 'stunned', 'drag'].includes(this.state)
  }

  demand(spot: Body | null, thief: Player | null) {
    this.wanted = spot
    this.thief = thief
  }

  hunt(player: Player) {
    this.hunted = player
    if (this.state === 'attack' || this.state === 'stunned') return
    this.letGo()
    this.enter('investigate')
    this.target = null
    this.pause = THEFT.silenceSeconds
  }

  abandonHunt() {
    this.hunted = null
    if (this.state !== 'attack' && this.state !== 'stunned') this.retreat()
  }

  get isAtLeisure() {
    return !this.isEntranced && !this.wanted && this.grip === 'none' && ['patrol', 'idle', 'investigate', 'search'].includes(this.state)
  }

  canPeer() {
    return this.isAtLeisure && this.form === 'man'
  }

  withdraw() {
    return this.isAtLeisure && this.hide()
  }

  keepForm(form: Form | null) {
    this.shifter.keep(form)
  }

  changeForm() {
    this.shifter.change(this.sim.night)
  }

  raid({ door, hideout }: Entrance, prey: Player) {
    this.stand()
    this.lastEntrance = door.id
    this.peer(hideout, bearing(hideout, door))
    this.sim.setDoor(door.id, true, true)
    this.burst(prey)
  }

  peer(spot: Body, yaw: number) {
    this.dismount()
    this.enter('idle')
    this.body = { ...spot }
    this.yaw = yaw
    this.target = null
    this.awareness.clear()
    this.stuck = 0
    this.grace = 0
    this.isPeering = true
  }

  burst(player: Player) {
    this.isPeering = false
    this.alert(player)
    this.doorTimer = -AMBUSH.startleSeconds
  }

  tail(player: Player, distance: number) {
    if (this.state !== 'stalk') {
      this.dismount()
      this.parkedLeft = Math.max(this.parkedLeft, STALK.seconds)
      this.enter('stalk')
      this.target = null
      this.awareness.clear()
      if (!this.travel(player.body)) {
        this.retreat()
        return false
      }
    }
    this.quarry = { player, distance }
    return true
  }

  freeze() {
    this.quarry = null
  }

  private bolt() {
    this.enter('bolt')
    this.parkedLeft = Math.max(this.parkedLeft, STALK.boltSeconds)
    return this.runAway()
  }

  dart() {
    if (!this.bolt()) return false
    this.flash('bolted', this.body)
    return true
  }

  slipAway(vanishes: boolean) {
    if (!vanishes && this.dart()) return
    const { body } = this
    this.disappear()
    this.flash('vanished', body)
  }

  private flash(act: 'bolted' | 'vanished', { floor, x, z }: Body) {
    this.sim.emit({ type: 'stalker', act, floor, x, z })
  }

  private disappear() {
    const refuge = this.hideout(STALK.refuge)
    if (refuge) this.warp(refuge)
    else this.retreat()
  }

  private shadow(dt: number) {
    if (!this.quarry) return
    const { player: { body }, distance } = this.quarry
    if (gap(this.body, body) < distance && this.hasClearLine(body, distance)) return void this.face(body, dt, FOOT.turn)
    if (this.isRepathDue(dt, STALK.repathSeconds) && !this.travel(body)) return this.retreat()
    this.follow(dt, STALK.pace)
  }

  private flee(dt: number) {
    if (this.follow(dt, STALK.bolt) || this.stateTime > STALK.boltSeconds || this.isUnseenAt(this.body, this.present())) this.disappear()
  }

  isBikeWatched() {
    return !this.isUnseenAt(this.bike, this.sim.standing())
  }

  private answerLure() {
    const spot = this.hunted ? null : this.lured ?? this.wanted
    if (!spot || (this.state === 'chase' && !this.lured) || ['attack', 'stunned', 'investigate'].includes(this.state)) return
    this.letGo()
    this.enter('investigate')
    this.travel(spot)
  }

  dazzle(drag: number) {
    this.drag = drag
    if (drag === 1) return
    this.letGo()
    this.dismount()
  }

  recoil() {
    this.drag = 1
    this.fury = 8
    this.sim.emit({ type: 'voice', line: 'rage' })
    this.retreat()
  }

  imprison() {
    this.lured = null
    this.captive = true
    this.dismount()
    this.stand()
    this.enter('search')
    this.muttering = 0
  }

  release() {
    if (!this.captive) return
    this.captive = false
    this.fury = 8
    this.beginSearch(this.body)
  }

  private paceCell(dt: number) {
    const room = roomAt(this.body.floor, this.body.x, this.body.z)
    if (!this.goal && room) this.stroll(this.pickPoint(room))
    if (this.follow(dt, this.rules.run)) this.goal = null
    this.rave(dt)
  }

  private rave(dt: number) {
    this.muttering -= dt
    if (this.muttering > 0) return
    this.muttering = between(this.rng, 4, 9)
    this.sim.emit({ type: 'voice', line: 'rage' })
  }

  sawHide(player: Player, locker: number) {
    if (this.state === 'chase' && this.target === player.id && this.unseen < 0.8) this.knownLocker = locker
  }

  retreat() {
    this.enter('retreat')
    this.target = null
    this.awareness.clear()
    const far = destinations.map((room) => this.pickPoint(room)).filter((point) => this.isOpen(point))
    far.sort((a, b) => this.playerDistance(b) - this.playerDistance(a))
    this.stroll(far[Math.floor(this.rng() * 4)])
  }

  update(dt: number) {
    if (this.isStaged) return
    this.speed = 0
    if (this.state === 'absent') return this.sim.hasTruce ? undefined : this.returnFromTruce()
    if (this.captive) return this.paceCell(dt)
    if (this.isPeering) return this.touch()
    this.stateTime += dt
    if (this.state === 'drag') return this.haul(dt)
    if (this.sim.hasTruce) return this.keepAway(dt)
    this.fury = Math.max(0, this.fury - dt)
    this.slip = Math.max(0, this.slip - dt)
    this.climbRest = Math.max(0, this.climbRest - dt)
    this.slipRest = Math.max(0, this.slipRest - dt)
    this.walkingLeft = Math.max(0, this.walkingLeft - dt)
    this.parkedLeft = Math.max(0, this.parkedLeft - dt)
    this.parkRest = Math.max(0, this.parkRest - dt)
    if (this.grace > 0 && this.exposed()) this.grace = Math.max(0, this.grace - dt)
    this.mutter(dt)
    this.answerLure()
    this.perceive(dt)
    this.seekPrey(dt)
    this.recoverBike(dt)
    this.track(dt)
    this.shift(dt)
    this.hold(dt)
    if (this.grip !== 'rise' && this.grip !== 'drop') this.act(dt)
    if (this.grip === 'ceiling') this.cling = Math.min(this.overhead(), this.cling)
    if (this.riding) this.bike = { ...this.body, yaw: this.yaw }
    this.touch()
  }

  private shift(dt: number) {
    const isUnseen = () => this.grip === 'none' && !this.present().some((player) => gap(player.body, this.body) < PRESENCE || this.watching(player, this.body))
    if (this.shifter.update(dt, this.sim.night, this.state, this.sim.finale !== null, isUnseen)) this.dismount()
  }

  protected override follow(dt: number, speed: number) {
    const pace = this.shifter.paceAfter(dt, this.state === 'chase')
    if (pace === 0) return false
    if (this.isScaling && !this.canScale) this.keepToFloor()
    return this.isScaling ? this.scale(dt, speed * pace) : super.follow(dt, speed * pace)
  }

  protected override travel(goal: Body) {
    this.isScaling = this.canScale
    if (this.isScaling) this.crawler.mood = this.state === 'chase' ? HUNTING : this.state === 'investigate' && this.aloft ? HANGING : this.state === 'patrol' ? pick(this.rng, ROAMING) : SEARCHING
    return super.travel(goal)
  }

  protected override passage(closed: number) {
    return { ...super.passage(closed), canScale: this.isScaling }
  }

  private get canScale() {
    if (!gaits[this.form].scales || this.walkingLeft > 0 || this.sim.finale || this.isEntranced || this.wanted || (this.grip !== 'none' && this.grip !== 'perch')) return false
    if (this.state !== 'chase' || this.aloft) return true
    const prey = this.sim.players.get(this.target ?? '')
    return this.climbRest === 0 && !!prey && gap(prey.body, this.body) > RUN_UP
  }

  private keepToFloor() {
    this.walkingLeft = WALKING_SECONDS
    if (this.aloft) this.letGo()
    else {
      this.crawler.rest()
      this.cling = -1
    }
    this.reroute()
  }

  private scale(dt: number, speed: number) {
    if (this.step >= this.path.length) return true
    const { crawler } = this
    const from = getSpot(this.body, this.cling)
    if (!crawler.isOn(this.path) && !crawler.plan(from, this.path, this.step, this.passage(3))) {
      this.keepToFloor()
      return false
    }
    const { ahead } = crawler
    const isShut = ahead.door >= 0 && !this.sim.world.doorOpen[ahead.door] && distance(this.body, ahead) < DOOR_EASE * 2
    if (this.waitsAt(dt, isShut ? doors[ahead.door] : undefined)) return false
    const spot = crawler.advance(from, this.paced(speed) * dt)
    if (distance(spot, from) > TURNING * dt) this.face(spot, dt, FOOT.turn)
    this.speed = Math.hypot(distance(spot, from), spot.y - from.y) / dt
    this.settle(spot, crawler.side)
    this.step = crawler.finish() ?? this.step
    return false
  }

  private settle(spot: Spot, side: Side) {
    this.crawler.side = side
    this.body = bodyOn(spot)
    this.cling = measureCling(spot, side)
    const grip = side === 'up' ? 'none' : 'perch'
    if (this.grip !== grip) this.take(grip, 0)
  }

  private act(dt: number) {
    const before = this.body
    this.think(dt)
    if (this.isOverhead && !clingable(this.body)) {
      this.body = before
      this.letGo()
    }
    this.considerWarp(dt)
  }

  private get isOverhead() {
    return this.grip === 'rise' || this.grip === 'ceiling'
  }

  private get aloft() {
    return this.isOverhead || this.grip === 'perch'
  }

  private get harmless() {
    return this.aloft || this.grip === 'drop' || this.grace > 0
  }

  private exposed() {
    return this.sim.standing().some((player) => gap(player.body, this.body) < PRESENCE || this.watching(player, this.body))
  }

  private take(grip: Grip, seconds: number) {
    this.grip = grip
    this.gripTime = 0
    this.gripLeft = seconds
  }

  private stand() {
    this.take('none', 0)
    this.cling = -1
    this.crawler.rest()
  }

  private crouch(seconds: number) {
    this.take('floor', seconds)
    this.cling = 0
  }

  private climb(seconds: number) {
    this.dismount()
    this.take('rise', seconds)
    this.cling = 0
  }

  private letGo() {
    if (!this.aloft) return
    const { body, fall } = landingUnder(this.body, this.cling)
    this.body = this.sim.world.move(body, 0, 0, FOOT.radius)
    this.fallFrom = fall
    this.crawler.rest()
    this.grace = GRACE_SECONDS
    this.climbRest = this.isBold ? between(this.rng, 16, 30) : between(this.rng, 25, 45)
    this.take('drop', this.isBold && this.state !== 'stunned' ? between(this.rng, 1.2, 4) : SCUTTLE_SECONDS)
  }

  private hold(dt: number) {
    this.gripTime += dt
    if (this.grip === 'rise') {
      this.cling = CEILING_HEIGHT * Math.min(1, this.gripTime / RISE_SECONDS)
      if (this.gripTime >= RISE_SECONDS) this.take('ceiling', this.gripLeft)
    } else if (this.grip === 'ceiling') {
      this.cling = Math.min(this.overhead(), this.cling + 3 * dt)
      const ahead = this.path.slice(this.step, this.step + 4)
      if (this.gripTime >= this.gripLeft || !ahead.every(clingable)) this.letGo()
    } else if (this.grip === 'drop') {
      const fallen = Math.min(1, this.gripTime / (DROP_SECONDS * Math.sqrt(this.fallFrom / CEILING_HEIGHT)))
      this.cling = this.fallFrom * (1 - fallen * fallen)
      if (fallen === 1) this.crouch(this.gripLeft)
    } else if (this.grip === 'floor') {
      if (!clingable(this.body) || (this.gripTime >= this.gripLeft && this.state !== 'stunned')) this.stand()
    }
  }

  private overhead() {
    const near = [this.body, ...this.path.slice(Math.max(0, this.step - 4), this.step + 6)]
    const crossed = passages.filter((door) => door.floor === this.body.floor && fromOpening(door, this.body) < DOOR_EASE * 2 && near.some((node) => doorAt(node) === door.id || fromOpening(door, node) < 0.3))
    const distance = Math.min(DOOR_EASE * 2, ...crossed.map((door) => fromOpening(door, this.body)))
    return DOOR_HEIGHT + (CEILING_HEIGHT - DOOR_HEIGHT) * Math.max(0, distance / DOOR_EASE - 1)
  }

  private get canClimb() {
    return hasDanger(this.sim.night, 'crawler') && gaits[this.form].climbs
  }

  private considerClimb() {
    if (!this.canClimb || this.grip !== 'none' || this.climbRest > 0 || !clingable(this.body) || this.overhead() < CEILING_HEIGHT) return
    if (this.rng() < (this.isBold ? 0.55 : 0.4)) this.climb(between(this.rng, 14, 26))
    else this.climbRest = 6
  }

  private considerWarp(dt: number) {
    if (!hasDanger(this.sim.night, 'crawler')) return
    this.warpRest = Math.max(0, this.warpRest - dt)
    if (this.warpRest > 0 || this.slip > 0 || this.stateTime === 0 || !['patrol', 'idle', 'search'].includes(this.state)) return
    this.warpRest = 1
    if (this.present().some((player) => this.witnesses(player))) return
    const point = this.hideout(14 + this.menace * 25)
    if (point) this.warp(point)
  }

  private warp(point: Body) {
    this.dismount()
    this.enter('idle')
    this.stand()
    this.body = point
    this.pause = between(this.rng, 1.5, 3)
    this.target = null
    this.awareness.clear()
    this.stuck = 0
    this.bikeLost = 0
    this.grace = GRACE_SECONDS
    this.warpRest = this.isBold ? between(this.rng, 28, 50) : between(this.rng, 45, 75)
    const nearest = this.findNearestPlayer(point)
    if (nearest) this.yaw = bearing(point, nearest.body)
    const perch = gaits[this.form].scales && this.rng() < 0.5 ? perchAbove(point) : null
    if (perch) this.settle(perch, perch.side)
    else if (this.canClimb && clingable(point) && this.overhead() === CEILING_HEIGHT && this.rng() < 0.5) {
      this.take('ceiling', between(this.rng, 8, 16))
      this.cling = CEILING_HEIGHT
    }
    this.sim.emit({ type: 'warp', ...point })
  }

  private witnesses(player: Player) {
    const distance = gap(player.body, this.body)
    const bright = this.riding || this.sim.powered || (player.light && player.battery > 0)
    if (distance > (bright ? WATCH_RANGE : DARK_SIGHT) || !this.watching(player, this.body)) return false
    return distance < PRESENCE || angleOff(player.body, player.yaw, this.body) < FACING
  }

  private mutter(dt: number) {
    this.muttering -= dt
    if (this.muttering > 0 || this.aloft || !['patrol', 'idle', 'search'].includes(this.state)) return
    this.muttering = between(this.rng, ...MUTTER_SECONDS) * (1 - ANGER.outbursts * this.anger)
    this.sim.emit({ type: 'voice', line: this.rng() < this.anger ? 'rage' : 'mutter' })
  }

  private track(dt: number) {
    const distance = this.playerDistance(this.body)
    const pressure = this.state === 'chase' ? 0.05 : distance < COMPANY ? 0.025 : distance > 30 ? -0.03 : -0.012
    this.menace = clamp(this.menace + pressure * dt, 0, 1)
    this.apart = distance < COMPANY ? 0 : this.apart + dt
  }

  sees(player: Player): boolean {
    if (player.status !== 'active' || !this.mayTake(player)) return false
    const distance = gap(this.body, player.body)
    const lit = player.light && player.battery > 0
    const range = this.rules.sight * (lit ? 1.25 : player.crouched ? 0.45 : 0.75) * (this.state === 'chase' ? 1.5 : 1)
    if (distance > range) return false
    const cone = this.state === 'chase' ? 2.2 : 1.05
    if (angleOff(this.body, this.yaw, player.body) > cone && distance > (player.crouched ? 1.1 : 2)) return false
    return this.hasView(player)
  }

  private notices(player: Player, dt: number) {
    const before = this.awareness.get(player.id) ?? 0
    if (!this.sees(player)) {
      this.awareness.set(player.id, Math.max(0, before - dt * 0.25))
      return false
    }
    const closeness = Math.max(0, 1 - gap(this.body, player.body) / (this.rules.sight * 1.6))
    const after = before + (dt * (0.6 + 2.6 * closeness)) / this.rules.noticeSeconds
    this.awareness.set(player.id, Math.min(1.2, after))
    if (after > 0.35 && before <= 0.35 && (this.state === 'patrol' || this.state === 'idle')) {
      this.enter('investigate')
      this.travel(player.body)
    }
    return after >= 1
  }

  private perceive(dt: number) {
    if (this.isEntranced || this.slip > 0 || ['attack', 'stunned', 'retreat', 'stalk', 'bolt'].includes(this.state)) return
    let best: Player | null = null
    for (const player of this.sim.players.values()) {
      if (this.notices(player, dt) && (!best || gap(this.body, player.body) < gap(this.body, best.body))) best = player
    }
    if (best && this.aloft && this.state !== 'chase' && gap(this.body, best.body) > POUNCE) return this.stalk(best, dt)
    if (best && (this.state !== 'chase' || (best.id !== this.target && this.unseen > 1))) this.chase(best)
  }

  private get anger() {
    const { finale, deposited, quota } = this.sim
    return finale || quota === 0 ? 0 : Math.min(1, deposited / quota)
  }

  private get lateness() {
    return this.sim.finale ? 0 : latenessAt(this.sim.elapsed)
  }

  private seekPrey(dt: number) {
    if (this.lateness === 0 || this.isOverhead || (this.state !== 'patrol' && this.state !== 'idle')) return
    this.restLeft -= dt
    const prey = this.restLeft <= 0 ? this.findNearestPlayer(this.body) : undefined
    if (!prey) return
    this.restLeft = LATE.slowestRest - (LATE.slowestRest - LATE.shortestRest) * this.lateness
    this.investigate(prey.body)
  }

  private stalk(player: Player, dt: number) {
    this.repathIn -= dt
    if (this.state === 'investigate' && this.repathIn > 0) return
    this.enter('investigate')
    this.repathIn = 0.6
    this.travel(player.body)
  }

  private chase(player: Player) {
    const fresh = this.state !== 'chase'
    this.letGo()
    this.enter('chase')
    this.target = player.id
    this.unseen = 0
    this.lastSeen = { ...player.body }
    this.knownLocker = null
    if (!fresh) return
    this.gallopFrom = gallopStart(this.sim.night, this.sim.elapsed)
    if (this.isBold && this.grip === 'none' && !this.riding && clingable(this.body) && this.rng() < 0.4) this.crouch(between(this.rng, 3, 6))
    this.sim.emit({ type: 'voice', line: 'spot' })
    this.sim.emit({ type: 'chase', player: player.id })
  }

  private think(dt: number) {
    if (this.hunted && this.state !== 'attack' && this.state !== 'stunned') return this.hound(this.hunted, dt)
    switch (this.state) {
      case 'patrol':
        return this.patrol(dt)
      case 'idle':
        this.pause -= dt
        if (this.pause <= 0) this.enter('patrol')
        return
      case 'investigate':
        return this.inspect(dt)
      case 'search':
        return this.search(dt)
      case 'stalk':
        return this.shadow(dt)
      case 'bolt':
        return this.flee(dt)
      case 'chase':
        return this.pursue(dt)
      case 'attack':
        if (this.stateTime > 2.2) this.leaveVictim()
        return
      case 'stunned':
        if (this.stateTime > this.stunnedFor) this.beginSearch(this.body)
        return
      case 'retreat':
        if (this.follow(dt, this.fury > 0 ? this.rules.run : this.rules.walk * 1.75) || this.stateTime > 25) this.enter('patrol')
    }
  }

  private leaveVictim() {
    const { night } = this.sim
    const isSwift = hasDanger(night, 'ambush') && this.sim.standing().length > 0
    if (!isSwift || !this.bolt()) this.retreat()
  }

  private inspect(dt: number) {
    if (this.isSeeking) this.approachCompany(dt)
    else if (this.lured) this.follow(dt, this.chaseSpeed)
    else if (this.wanted) this.fetch(dt, this.wanted, this.thief, SCENT_SECONDS)
    else if (this.follow(dt, this.rules.walk * (this.aloft ? 1.25 : 1.7) * (1 + LATE.haste * this.lateness))) this.beginSearch(this.body)
  }

  private hound(player: Player, dt: number) {
    this.pause -= dt
    if (this.isSilent) return
    if (this.state !== 'chase') this.chase(player)
    this.rave(dt)
    this.fetch(dt, player.body, player, REPATH_SECONDS)
  }

  private fetch(dt: number, spot: Body, thief: Player | null, repathSeconds: number) {
    if (this.isRepathDue(dt, repathSeconds)) this.travel(spot)
    this.follow(dt, this.chaseSpeed)
    if (thief?.status === 'hidden' && gap(this.body, spot) < 1.8 && this.canTouch(thief)) this.seize(thief)
  }

  private patrolGoals(): Body[] {
    const ideal = CLOSEST_PATROL + this.menace * FARTHER_PATROL * (1 - ANGER.closer * this.anger)
    const score = (point: Body) => Math.abs(this.playerDistance(point) - ideal) + this.rng() * 14
    return this.openSpots(7)
      .map((point) => ({ point, score: score(point) }))
      .sort((a, b) => a.score - b.score)
      .map(({ point }) => point)
  }

  private findCompany() {
    return closest(this.sim.standing().filter(({ status }) => status === 'active'), ({ body }) => travelCost(body, this.body))
  }

  private seekCompany() {
    if (this.isBold || this.apart < COMPANY_SECONDS || !this.findCompany()) return false
    this.enter('investigate')
    this.isSeeking = true
    return true
  }

  private approachCompany(dt: number) {
    const prey = this.findCompany()
    const isLost = !prey || (this.isRepathDue(dt, SEEKING.repathSeconds) && !this.travel(prey.body))
    if (isLost) this.apart = 0
    if (this.apart === 0) return this.beginSearch(isLost ? this.body : prey.body)
    this.follow(dt, this.chaseSpeed * SEEKING.pace)
  }

  private patrol(dt: number) {
    if (this.seekCompany()) return
    if (!this.goal) {
      this.considerClimb()
      if (!this.patrolGoals().some((point) => this.stroll(point))) this.travel(insideExit(3))
      if (this.aloft) return
    }
    if (!this.follow(dt, this.riding ? this.rules.patrolRide : this.rules.walk)) return
    this.steal()
    this.considerParking()
    this.enter('idle')
    this.pause = between(this.rng, 1.5, 4.5)
  }

  private considerParking() {
    if (!this.riding || this.parkRest > 0) return
    this.dismount()
    this.parkedLeft = between(this.rng, ...PARKING.seconds)
    this.parkRest = this.parkedLeft + PARKING.restSeconds
  }

  private steal() {
    if (this.aloft || !this.rules.thief || !this.sim.supplies.canSpareBottle()) return
    const loot = this.sim.supplies.items.find((item) => isBottle(item.kind) && gap(item, this.body) < 3.5)
    if (!loot) return
    this.sim.supplies.remove(loot.id)
    this.sim.emit({ type: 'voice', line: 'steal' })
  }

  private beginSearch(around: Body) {
    this.enter('search')
    this.lastSeen = { ...around }
    this.searchLeft = this.rules.searchSeconds
    this.visited.clear()
  }

  private search(dt: number) {
    this.searchLeft -= dt
    if (this.pause > 0) {
      this.pause -= dt
      this.yaw = wrapAngle(this.yaw + Math.sin(this.stateTime * 1.7) * dt * 1.4)
      return
    }
    const spot = this.goal ?? this.nextSearchPoint()
    if (this.searchLeft <= 0 || !spot) {
      this.target = null
      if (!this.aloft) this.sim.emit({ type: 'voice', line: 'lost' })
      return this.enter('patrol')
    }
    if (!this.goal) this.travel(spot)
    if (!this.follow(dt, this.rules.walk * 1.5)) return
    this.goal = null
    this.pause = between(this.rng, 0.8, 1.8)
    this.checkLocker()
  }

  private nextSearchPoint(): Body | null {
    const around = this.lastSeen ?? this.body
    const locker = lockers.find((entry) => !this.visited.has(entry.id) && gap(entry, around) < 9 && this.rng() < 0.5)
    if (locker) {
      this.visited.add(locker.id)
      return getLockerFront(locker)
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const point = this.blurred(around, 9)
      if (this.isOpen(point)) return point
    }
    return null
  }

  private checkLocker() {
    if (this.harmless) return
    for (const player of this.sim.players.values()) {
      if (player.status !== 'hidden' || player.locker === null || !this.mayTake(player) || gap(this.body, lockers[player.locker]) > 1.8 || !this.canTouch(player)) continue
      if (this.rng() < this.rules.lockerChance * CHECK_SHARE) this.grab(player)
    }
  }

  private get chaseSpeed() {
    if (this.hunted) return THEFT.speed
    return (this.riding ? this.rules.ride : this.rules.run) * (this.wanted ? RAGE.speed : this.fury > 0 ? 1.12 : 1)
  }

  private openLocker(locker: (typeof lockers)[number], player: Player, dt: number) {
    if (!this.goal) this.travel(getLockerFront(locker))
    const hasArrived = this.follow(dt, this.rules.walk * 1.4)
    if ((hasArrived || gap(this.body, locker) < 1.2) && this.canTouch(player)) this.seize(player)
    else if (hasArrived) this.beginSearch(this.body)
  }

  private pursue(dt: number) {
    const player = this.target ? this.sim.players.get(this.target) : undefined
    if (!player || !this.sim.standing().includes(player)) {
      this.target = null
      return this.beginSearch(this.body)
    }
    if (!this.sim.turns.allows('monster', player)) return this.retreat()
    if (this.knownLocker !== null && player.status === 'hidden') return this.openLocker(lockers[this.knownLocker], player, dt)
    this.knownLocker = null
    this.unseen = this.sees(player) ? 0 : this.unseen + dt
    if (this.unseen < 1.4 && player.status === 'active') this.lastSeen = { ...player.body }
    if (this.considerSlip(player)) return
    if (this.aloft && gap(landingUnder(this.body, 0).body, player.body) < POUNCE) return this.letGo()
    const goal = this.lastSeen ?? this.body
    if (this.isRepathDue(dt, REPATH_SECONDS) && (!this.goal || gap(this.goal, goal) > 0.4)) this.travel(goal)
    const arrived = this.follow(dt, this.chaseSpeed)
    if (arrived && this.unseen === 0) this.moveCloser(dt, this.chaseSpeed, goal)
    const patience = this.wanted ? RAGE.patience : 1
    if ((arrived && this.unseen > 1.4 * patience) || this.unseen > 9 * patience) {
      this.sim.emit({ type: 'escaped' })
      this.beginSearch(goal)
    }
  }

  private considerSlip(player: Player) {
    const distance = gap(this.body, player.body)
    if (this.wanted || !this.isBold || this.drag < 1 || this.riding || this.slipRest > 0 || this.stateTime < 2.5 || this.unseen > 0 || distance < 6 || distance > 14) return false
    const { scales } = gaits[this.form]
    if (!scales && (!this.canClimb || !clingable(this.body) || this.overhead() < CEILING_HEIGHT)) return false
    this.slipRest = 5
    if (this.rng() > 0.35) return false
    const refuge = this.hideout(distance + 8)
    if (!refuge) return false
    this.enter('patrol')
    this.target = null
    this.awareness.clear()
    this.slip = between(this.rng, 4, 6)
    this.slipRest = between(this.rng, 30, 50)
    if (!scales) this.climb(between(this.rng, 10, 16))
    this.travel(refuge)
    this.sim.emit({ type: 'escaped' })
    return true
  }

  private seize(player: Player) {
    if (!this.harmless) this.grab(player)
  }

  private touch() {
    if (this.harmless || this.isSilent || this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat' || this.state === 'bolt' || this.state === 'absent') return
    for (const player of this.sim.players.values()) {
      if ((this.hunted && player !== this.hunted) || !this.reaches(player)) continue
      if (this.lured || (this.state === 'chase' && this.stateTime > WARNING_SECONDS)) return this.grab(player)
      if (this.state !== 'chase') return this.chase(player)
    }
  }

  private reaches(player: Player) {
    if (player.status !== 'active' || !this.mayTake(player) || gap(this.body, player.body) > (this.riding ? CATCH.bike : CATCH.foot * gaits[this.form].reach) || !this.canTouch(player)) return false
    return this.state === 'chase' ? this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING) : this.sees(player)
  }

  private grab(player: Player) {
    this.dismount()
    this.stand()
    this.enter('attack')
    this.yaw = bearing(this.body, player.body)
    if (!this.hunted && this.form === 'man' && this.sim.abduction.begin(player)) this.takeAway(player)
    else this.sim.capture(player)
  }

  private takeAway(player: Player) {
    this.enter('drag')
    this.target = player.id
    this.stroll(this.hideout(DRAG.seconds * DRAG.pace) ?? this.randomSpot())
  }

  private haul(dt: number) {
    const victim = this.sim.players.get(this.target ?? '')
    if (!victim?.taken) return this.retreat()
    this.follow(dt, DRAG.pace)
    this.yaw = bearing(this.body, victim.body)
    if (this.stateTime < DRAG.seconds) return
    this.sim.abduction.strike(this.hideout(DRAG.wakeDistance))
    this.retreat()
  }

  private get rideSteps() {
    return this.state === 'chase' ? RIDE_STEPS.chase : RIDE_STEPS.calm
  }

  private get isAfoot() {
    return this.form !== 'man' || this.hunted !== null || this.parkedLeft > 0
  }

  private get canMount() {
    if (this.riding || this.isAfoot || this.grip !== 'none' || this.path.length - this.step < this.rideSteps) return false
    return [this.body, ...this.path.slice(this.step, this.step + LOOK_AHEAD)].every((place) => place.floor === this.body.floor && canRide(place))
  }

  protected considerRiding() {
    if (this.state === 'drag' || !this.canMount || gap(this.body, this.bike) > 2.2) return
    this.riding = true
    this.body = { floor: this.bike.floor, x: this.bike.x, z: this.bike.z }
    this.doorTimer = -MOUNT_SECONDS
  }

  protected dismount() {
    if (!this.riding) return
    this.riding = false
    this.bike = { ...this.body, yaw: this.yaw }
  }

  private recoverBike(dt: number) {
    const useful = RIDE_STATES.includes(this.state) && gap(this.body, this.bike) > 2.2 && this.canMount
    const isWatched = () => this.isBikeWatched() || !this.isUnseenAt(this.body, this.sim.standing())
    this.bikeLost = useful && !isWatched() ? this.bikeLost + dt : 0
    if (this.bikeLost < OFFSCREEN_BIKE_SECONDS) return
    this.bikeLost = 0
    this.bike = { ...this.body, yaw: this.yaw }
    this.riding = true
  }
}

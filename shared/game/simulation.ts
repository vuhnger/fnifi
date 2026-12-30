import { Abduction } from '../monster/abduction.ts'
import { chooseLocks } from '../map/breaches.ts'
import { type Door, type Floor, isMachineOn, isOutOfReach, isUnderground, EXIT, INWARD_YAW, MACHINES, NEST, START, doors } from '../map/building.ts'
import { Cameras } from '../player/camera.ts'
import { canBuy, canReturn, canStake, listLoads, stow, takeAnyBottle, takeKind, takeReturn, takeStake } from '../player/deliveries.ts'
import { Depths } from '../oddities/depths.ts'
import { Descent, isCardHold, isForDescent } from '../objectives/descent.ts'
import { Director } from './director.ts'
import { Diving } from '../player/diving.ts'
import { Drone } from '../monster/drone.ts'
import type { Finale } from '../objectives/finale.ts'
import { lockers } from '../map/furniture/furniture.ts'
import { Ambush } from '../monster/ambush.ts'
import { Stalking } from '../monster/stalking.ts'
import { Intrusion } from '../monster/intrusion.ts'
import { Follower } from '../monster/follower.ts'
import { Kidnapping } from '../monster/kidnapping.ts'
import { Lecturer } from '../monster/lecturer.ts'
import { Laptops } from '../objects/laptops.ts'
import { Lottery, isLotteryOpen } from '../objects/lottery.ts'
import { Lift, isInLift, liftDoorOn } from '../objects/lift.ts'
import { canHide, getStepOut } from '../player/hiding.ts'
import { type Look, seatLook } from '../player/look.ts'
import { Lookalike } from '../oddities/lookalike.ts'
import { distance } from '../common/math.ts'
import { Microwave } from '../objects/microwave.ts'
import { Mimic } from '../monster/mimic.ts'
import { Mishaps } from '../oddities/mishaps.ts'
import { Monster } from '../monster/monster.ts'
import { Mourners } from '../oddities/mourners.ts'
import { Objectives, isForObjective } from '../objectives/objectives.ts'
import { Oddities } from '../oddities/oddities.ts'
import type { OddityPlayer, Site } from '../oddities/oddity.ts'
import { Penguins } from '../oddities/penguins.ts'
import { Possession } from '../monster/possession.ts'
import { Pond } from '../oddities/pond.ts'
import { hasEscaped, isExpectedBack, isTakingPart, markAway, markBack, passHost, rejoin } from './presence.ts'
import { type Rng, createRng } from '../common/rng.ts'
import {
  type Good,
  type Item,
  type ItemKind,
  ACTION_REACH,
  AIR,
  BATTERY_SECONDS,
  BLEED_SECONDS,
  BREAKER,
  BREAKER_SECONDS,
  CARRY,
  CUT_BLEED_SECONDS,
  DEPOSIT_NOISE,
  DEPOSIT_SECONDS,
  LOTTERY,
  DESCENT,
  FALSE_ENDING_SECONDS,
  GLIMPSE_AT,
  JUMP,
  LENIENT_RADIUS,
  MAX_PLAYERS,
  MAX_STEP,
  MERCY_SECONDS,
  OPERATION_MERCY_SECONDS,
  MICROWAVE_LOAD_SECONDS,
  MOURNERS,
  MOVE_BURST,
  LAST_BLEED_SECONDS,
  NIGHT_SECONDS,
  REACH,
  REMAINS_AFTER_NIGHT,
  RESPAWN_SECONDS,
  REVIVE_SECONDS,
  SHELTER_SECONDS,
  SPEED,
  SWIM,
  THEFT,
  TOGETHER,
  WAKE_SECONDS,
  TODDLER,
  GUARD_ROBOT,
  FLOOD_NOISE,
  FOG_SIGHT,
  getBurst,
  hasRoom,
  isBottle,
  isReturnable,
  liftBetween,
  pantValue,
  getSackSpace,
} from './rules.ts'
import { LAST_NIGHT, type Mode, hasDanger, hasSecondChances, isBottleNight, nightOn, getPrize, getQuota, getRules } from './nights.ts'
import { type StashArea, stashOn } from './stash.ts'
import { type Condition, conditionOn, isFlooded } from './conditions.ts'
import { Shouting } from '../player/shouts.ts'
import { FilamentPrinter } from '../objects/filamentPrinter.ts'
import { Emoting } from '../player/emotes.ts'
import { fights } from '../objectives/fights.ts'
import { Lookouts } from '../player/lookout.ts'
import { type Action, type Catcher, type Correction, type Ending, type GameEvent, type Hold, type Input, type LossReason, type Phase, type PlayerStatus, type PlayerView, type Snapshot, type WorldState, canBeHelped, canDrink, isUnharmed } from './state.ts'
import { ExitKey } from '../objects/exitKey.ts'
import { Sacks } from '../objects/sacks.ts'
import { Supplies } from '../objects/supplies.ts'
import { prepareBuilding } from './preparation.ts'
import { Throws } from '../objects/throws.ts'
import { Stench } from '../monster/stench.ts'
import { Surgeon } from '../monster/surgeon.ts'
import { StudentOffice } from '../objects/studentOffice.ts'
import { isInReplica } from '../map/terminals.ts'
import { Theft } from '../player/theft.ts'
import { Touches } from '../objects/touch.ts'
import { Voices } from '../player/voices.ts'
import { Trail } from '../player/trail.ts'
import { Traps } from '../objects/traps.ts'
import { Turns } from '../monster/turns.ts'
import { Universe } from '../objectives/voyage.ts'
import { GuardRobot } from '../monster/guardRobot.ts'
import { type Body, type Shutter, World, isBeside, gap } from '../map/world.ts'
import { POND_EDGE, isInPond } from '../map/pond.ts'

export type Player = Omit<PlayerView, keyof Body | 'hold' | 'wounded' | 'drugged' | 'emote' | 'laden' | 'seat'> & {
  body: Body
  seat: Seated | null
  hold: Hold | null
  resume: PlayerStatus | null
  wounded: number
  drugged: number
  recovering: boolean
  sheltered: number
  allowance: number
  stride: number
  torchBackAt: number
  gasp: number
}

type Seated = { yaw: number; stand: Body }

const STEP_SECONDS = 0.45
const START_ROW = { length: 4, gap: 0.9 }
const ODDITY_RANGE = 60
const handsNeeded: ReadonlySet<Action['type']> = new Set<Action['type']>(['locker', 'throw', 'cava', 'printed', 'place', 'snap', 'shine', 'emote'])

const getStart = (color: number): Body => ({ floor: START.floor, x: START.x + ((color % START_ROW.length) - START_ROW.length / 2) * START_ROW.gap, z: START.z - Math.floor(color / START_ROW.length) * START_ROW.gap })
const isNear = (a: Body, b: Body, reach = REACH) => gap(a, b) <= reach

export class Simulation {
  readonly world = new World()
  readonly players = new Map<string, Player>()
  readonly monster: Monster
  readonly surgeon: Surgeon
  readonly follower: Follower
  readonly guardRobot: GuardRobot
  readonly turns = new Turns(this)
  readonly drone: Drone
  readonly traps: Traps
  readonly director: Director
  readonly objectives: Objectives
  readonly microwave = new Microwave(this)
  readonly printer = new FilamentPrinter(this)
  private readonly laptops = new Laptops(this)
  readonly theft: Theft
  readonly office = new StudentOffice(this)
  private readonly stench = new Stench(this)
  private readonly shouting = new Shouting(this)
  private readonly emoting = new Emoting(this)
  private readonly lookouts = new Lookouts(this)
  private readonly touches = new Touches(this)
  private readonly cameras = new Cameras(this)
  private readonly trail = new Trail(this)
  private readonly mishaps = new Mishaps(this)
  private readonly intrusion = new Intrusion(this)
  private readonly ambush: Ambush
  private readonly stalking: Stalking
  private readonly mimic: Mimic
  readonly voices = new Voices()
  readonly lookalike: Lookalike
  readonly abduction: Abduction
  readonly kidnapping: Kidnapping
  readonly possession: Possession
  readonly lecturer: Lecturer
  readonly lift = new Lift(this)
  readonly universe: Universe
  readonly diving: Diving
  readonly descent: Descent
  private readonly exitKey = new ExitKey(this)
  readonly sacks = new Sacks(this)
  private readonly depths: Depths
  readonly supplies: Supplies
  private readonly throws = new Throws(this)
  notes: number[] = []
  phase: Phase = 'lobby'
  night = 1
  elapsed = 0
  time = 0
  quota = 0
  stash: StashArea | null = null
  condition: Condition | null = null
  deposited = 0
  money = 0
  powered = true
  lastBottle: 'none' | 'loose' | 'done' = 'none'
  loss: LossReason | null = null
  ending: Ending | null = null
  mercy = false
  finale: Finale | null = null
  lottery: Lottery | null = null

  private readonly seed: number
  private readonly firstNight: number
  private readonly mode: Mode
  locks: readonly boolean[] = []
  private readonly rng: Rng
  oddities: Oddities | null = null
  private mourners: Mourners | null = null
  private pond: Pond | null = null
  private penguins: Penguins | null = null
  private events: GameEvent[] = []
  private revision = 0
  private blackoutsPassed = 0
  private banked = 0
  private curtainIn = 0

  constructor(seed: number, firstNight = 1, mode: Mode = 'nights') {
    this.seed = seed
    this.firstNight = firstNight
    this.mode = mode
    this.rng = createRng(seed)
    this.supplies = new Supplies(this, this.rng, seed)
    this.monster = new Monster(this, this.rng, seed)
    this.theft = new Theft(this, this.rng)
    const surgeonRng = createRng((seed ^ 0x51f15e) >>> 0)
    this.surgeon = new Surgeon(this, surgeonRng)
    this.traps = new Traps(this, surgeonRng)
    this.follower = new Follower(this, createRng((seed ^ 0x1b56c4e9) >>> 0))
    this.guardRobot = new GuardRobot(this, createRng((seed ^ 0x3a7c41d) >>> 0))
    this.drone = new Drone(this, createRng((seed ^ 0x6d2b79f5) >>> 0))
    this.ambush = new Ambush(this, createRng((seed ^ 0x2c1b3c6d) >>> 0))
    this.stalking = new Stalking(this, createRng((seed ^ 0x4e67c6a7) >>> 0))
    this.director = new Director(this, createRng(~seed))
    this.mimic = new Mimic(this, seed + 1)
    this.lookalike = new Lookalike(this, seed + 2)
    this.abduction = new Abduction(this, seed + 3)
    this.kidnapping = new Kidnapping(this)
    this.possession = new Possession(this, createRng((seed ^ 0x3b9aca07) >>> 0))
    this.lecturer = new Lecturer(this, createRng((seed ^ 0x71c9a5e3) >>> 0))
    this.objectives = new Objectives(this, createRng((seed ^ 0x9e3779b9) >>> 0))
    this.universe = new Universe(this, (seed ^ 0x5bd1e995) >>> 0)
    this.diving = new Diving(this, (seed ^ 0x1b56c4e9) >>> 0)
    this.descent = new Descent(this, (seed ^ 0x2745937f) >>> 0)
    this.depths = new Depths(this, (seed ^ 0x6c8e9cf5) >>> 0)
  }

  get rules() {
    const rules = getRules(this.night, this.taking)
    return this.condition === 'fog' ? { ...rules, sight: rules.sight * FOG_SIGHT } : rules
  }

  private get taking() {
    return [...this.players.values()].filter(isTakingPart).length
  }

  get exitOpen() {
    if (nightOn(this.night).kind !== 'bottles') return this.finale?.opensExit || this.lastBottle === 'done'
    return this.deposited >= this.quota && !this.objectives.isOwing && !this.exitKey.isLocked
  }

  get hasTruce() {
    return this.possession.isActive || this.kidnapping.isActive || this.objectives.hasTruce
  }

  emit(event: GameEvent) {
    this.events.push(event)
  }

  drain(): GameEvent[] {
    const events = this.events
    this.events = []
    return events
  }

  standing() {
    return this.unharmed().filter(({ body, taken }) => !isOutOfReach(body) && taken !== 'possessed')
  }

  unharmed() {
    return [...this.players.values()].filter(isUnharmed)
  }

  addPlayer(id: string, name: string, look?: Look): Player | null {
    if (this.players.size >= MAX_PLAYERS) return null
    const taken = new Set([...this.players.values()].map((player) => player.color))
    const color = Array.from({ length: MAX_PLAYERS }, (_, index) => index).find((entry) => !taken.has(entry))!
    const player: Player = { id, name, color, look: look ?? seatLook(color), host: this.players.size === 0, resume: null, ...this.fresh(color) }
    if (this.phase === 'playing') player.status = 'waiting'
    this.players.set(id, player)
    return player
  }

  dress(id: string, look: Look) {
    const player = this.players.get(id)
    if (player && this.phase === 'lobby') player.look = look
  }

  removePlayer(id: string) {
    const player = this.players.get(id)
    if (!player) return
    this.supplies.drop(listLoads(player), this.descent.findReturn(this.universe.findReturn(player.body)))
    this.players.delete(id)
    this.voices.forget(id)
    passHost(this.players.values())
    this.settle()
  }

  disconnect(id: string) {
    const player = this.players.get(id)
    if (!player) return
    this.rise(player)
    markAway(player)
    passHost(this.players.values())
  }

  reconnect(id: string) {
    const player = this.players.get(id)
    if (!player) return
    markBack(player)
    passHost(this.players.values())
    this.settle()
  }

  private fresh(color: number) {
    return {
      body: getStart(color),
      yaw: INWARD_YAW,
      pitch: 0,
      speed: 0,
      crouched: false,
      height: 0,
      air: 1,
      gasp: 0,
      light: true,
      battery: 1,
      bag: [] as ItemKind[],
      deliveries: [] as number[],
      status: 'active' as PlayerStatus,
      locker: null,
      bleed: 0,
      held: false,
      clung: 0,
      wounded: 0,
      drugged: 0,
      taken: null,
      seat: null,
      concussed: 0,
      drunk: 0,
      stench: 0,
      recovering: false,
      sheltered: 0,
      hold: null,
      allowance: MOVE_BURST,
      stride: 0,
      torchBackAt: 0,
    }
  }

  startNight(night: number) {
    this.night = Math.max(1, Math.min(LAST_NIGHT, night))
    if (this.night === 1) this.banked = 0
    this.money = this.banked
    this.phase = 'playing'
    this.elapsed = 0
    this.deposited = 0
    this.quota = getQuota(this.night, this.players.size)
    this.lottery = this.mode === 'lottery' && this.quota > 0 ? new Lottery(this.rng, getPrize(this.players.size)) : null
    this.stash = stashOn(this.seed, this.night, this.players.size)
    this.condition = conditionOn(this.seed, this.night)
    this.powered = true
    this.blackoutsPassed = 0
    this.lastBottle = 'none'
    this.loss = null
    this.ending = null
    this.mercy = false
    this.finale = null
    this.throws.reset()
    this.clearThreats()
    this.director.reset()
    this.intrusion.reset()
    this.ambush.reset()
    this.stalking.reset()
    this.world.shutters = []
    this.locks = chooseLocks(this.seed, this.night)
    this.locks.forEach((isLocked, id) => {
      this.world.doorLocked[id] = isLocked
      this.world.doorOpen[id] = !isLocked && (id >= doors.length || this.rng() < 0.3)
    })
    this.office.lock()
    this.lift.reset()
    this.universe.reset()
    this.diving.reset()
    this.descent.reset()
    this.gather()
    this.objectives.reset()
    this.oddities = new Oddities(this.seed, this.night, this.world)
    this.mourners = new Mourners(this.seed, this.night, this.world)
    this.pond = new Pond(this.seed + this.night, this.world, (event) => this.emit(event))
    this.penguins = new Penguins(this.seed + this.night, this.world, (event) => this.emit(event))
    this.touches.reset((this.seed ^ (this.night * 0x2545f491)) >>> 0)
    this.cameras.reset((this.seed ^ (this.night * 0x1b873593)) >>> 0)
    this.mishaps.reset((this.seed ^ (this.night * 0x38b34ae5)) >>> 0)
    this.trail.reset((this.seed ^ (this.night * 0x5bd1e995)) >>> 0)
    this.supplies.scatter()
    this.office.stock((this.seed ^ (this.night * 0x27d4eb2f)) >>> 0)
    this.exitKey.reset((this.seed ^ (this.night * 0x2f6e2b1)) >>> 0)
    this.sacks.reset()
    this.revision++
    this.traps.leaveRemains(this.night - REMAINS_AFTER_NIGHT, isBottleNight(this.night) ? this.supplies.freeSpots() : [])
    this.emit({ type: 'night', night: this.night })
    if (!isBottleNight(this.night)) this.openFight()
  }

  private openFight() {
    const { kind } = nightOn(this.night)
    if (kind !== 'bottles') this.finale = fights[kind](this)
  }

  toLobby() {
    this.phase = 'lobby'
    this.condition = null
    this.universe.forget()
    this.descent.forget()
    this.gather()
    this.clearThreats()
  }

  private gather() {
    for (const player of this.players.values()) rejoin(player, this.fresh(player.color))
  }

  private clearThreats() {
    for (const threat of [this.monster, this.theft, this.microwave, this.printer, this.laptops, this.stench, this.surgeon, this.follower, this.guardRobot, this.drone, this.turns, this.traps, this.shouting, this.emoting, this.lookouts, this.mimic, this.lookalike, this.abduction, this.depths, this.kidnapping, this.possession, this.lecturer]) threat.reset()
  }

  proceed(id: string) {
    if (!this.players.get(id)?.host) return
    if (this.phase === 'lobby') this.startNight(this.firstNight)
    else if (this.phase === 'lost') this.retry()
    else if (this.phase === 'ending' && this.night === LAST_NIGHT) this.toLobby()
    else if (this.phase !== 'playing') this.startNight(this.night + 1)
  }

  private retry() {
    const isRematch = this.finale !== null && isBottleNight(this.night)
    this.startNight(this.night)
    if (!isRematch) return
    this.layBottles()
    this.deposited = this.quota
    this.openFight()
  }

  layBottles() {
    this.supplies.layBottles(this.onlookers())
    this.sacks.stock((this.seed ^ (this.night * 0x165667b1)) >>> 0)
  }

  confiscate(player: Player) {
    const taken = listLoads(player).filter(({ kind }) => isBottle(kind))
    player.bag = player.bag.filter((kind) => !isBottle(kind))
    player.deliveries = []
    if (player.hold?.kind === 'machine' || player.hold?.kind === 'ticket') player.hold = null
    this.supplies.scatterLoads(player.body, taken, this.supplies.freeSpots().filter((spot) => gap(spot, player.body) > GUARD_ROBOT.scatterDistance))
    return taken.map(({ kind }) => kind)
  }

  setDoor(id: number, open: boolean, slam: boolean) {
    if (this.world.doorOpen[id] === open || this.world.doorLocked[id]) return
    this.world.doorOpen[id] = open
    this.revision++
    this.emit({ type: 'door', door: id, open, slam })
  }

  lockDoors(ids: readonly number[], locked: boolean) {
    if (locked) this.guardRobot.bolt.release()
    for (const id of ids) {
      if (locked) this.setDoor(id, false, true)
      this.world.doorLocked[id] = locked || this.locks[id]
    }
    this.reroute()
  }

  setShutters(shutters: readonly Shutter[]) {
    if (shutters.length > 0) this.guardRobot.bolt.release()
    this.world.shutters = shutters
    this.reroute()
  }

  private reroute() {
    this.revision++
    this.monster.reroute()
    this.guardRobot.reroute()
    if (this.possession.isActive) this.possession.reroute()
  }

  nearestOpenDoor(body: Body, min: number, max: number): Door | null {
    const occupied = (door: Door) => [...this.players.values()].some((player) => isNear(player.body, door, 1.4)) || isNear(this.monster.body, door, 1.4)
    return (
      doors
        .filter((door) => door.floor === body.floor && this.world.doorOpen[door.id] && distance(door, body) > min && distance(door, body) < max && door.kind !== 'lift' && !occupied(door))
        .sort((a, b) => distance(a, body) - distance(b, body))[0] ?? null
    )
  }

  private canWalk({ status, held, taken, seat }: Player) {
    return this.phase === 'playing' && status === 'active' && !held && !taken && !seat
  }

  applyInput(id: string, input: Input): Correction | null {
    const player = this.players.get(id)
    if (!player) return null
    if (player.taken !== 'possessed') {
      const { yaw, pitch, crouched, light } = input
      Object.assign(player, { yaw, pitch, crouched, light })
    }
    if (isInPond(player.body)) return this.diving.move(player, input)
    const canMove = this.canWalk(player)
    if (canMove && player.height > 0 && input.height === 0) this.noise(player.body, JUMP.noise)
    const lift = liftBetween(player.height, input.height)
    player.height = canMove ? input.height : 0
    const correct = () => ({ body: { ...player.body }, asked: { floor: input.floor, x: input.x, z: input.z } })
    if (!canMove) return isNear(player.body, input, 0.3) ? null : correct()
    const dx = input.x - player.body.x
    const dz = input.z - player.body.z
    const distance = Math.hypot(dx, dz)
    if (distance < 1e-4 && input.floor === player.body.floor) return null
    if (distance > player.allowance) return correct()
    player.body = this.world.move(player.body, dx, dz, LENIENT_RADIUS, lift)
    player.allowance -= distance
    player.stride += distance
    if (player.hold && distance > 0.05 && !this.isReviving(player)) player.hold = null
    return isNear(player.body, input, 0.35) ? null : correct()
  }

  private canDo(player: Player, { type }: Action) {
    return player.status === 'active' && !(this.isLaden(player) && handsNeeded.has(type))
  }

  private actRestrained(player: Player, action: Action) {
    if (action.type === 'release') player.hold = null
    else if (action.type === 'unhide') this.leaveLocker(player)
    else if (action.type === 'struggle') this.struggle(player)
    else if (player.taken === 'possessed') return true
    else if (action.type === 'shout') this.shouting.shout(player, action.call)
    else if (action.type === 'command') this.descent.command(player, action)
    else if (action.type === 'mark') this.lookouts.mark(player, action)
    else if (action.type === 'rise' && !this.kidnapping.isActive) this.rise(player)
    else return false
    return true
  }

  private struggle(player: Player) {
    this.possession.struggle(player)
    this.finale?.struggle(player)
  }

  private actApart(player: Player, action: Action) {
    if (isInPond(player.body)) this.diving.act(player, action)
    else if (action.type === 'dive') this.diving.enter(player)
    else if (isForObjective(action)) this.objectives.act(player, action)
    else if (isForDescent(action)) this.descent.act(player, action)
    else return false
    return true
  }

  act(id: string, action: Action) {
    const player = this.players.get(id)
    if (!player || this.phase !== 'playing') return
    if (this.actRestrained(player, action) || player.taken || player.seat) return
    if (action.type === 'drink') return this.drink(player)
    if (!this.canDo(player, action)) return
    if (this.actApart(player, action)) return
    switch (action.type) {
      case 'item':
        return this.pickUp(player, action.id)
      case 'door':
        return this.useDoor(player, action.id)
      case 'lift':
        return this.useLift(player, action.floor)
      case 'locker':
        return this.enterLocker(player, action.id)
      case 'hold':
        return this.beginHold(player, action)
      case 'print':
        return this.printer.start(player)
      case 'gate':
        return this.universe.cross(player)
      case 'answer':
        return this.universe.answer(player, action.question, action.choice)
      case 'exit':
        return this.leave(player)
      case 'nest':
        return this.bringHome(player)
      case 'throw':
        return this.throwBottle(player, takeAnyBottle(player), action.yaw)
      case 'cava':
      case 'printed':
        return this.throwBottle(player, takeKind(player.bag, action.type), action.yaw)
      case 'place':
        return this.placeLaptop(player, action.yaw)
      case 'snap':
        return this.cameras.snap(player, action.yaw)
      case 'shine':
        return this.trail.shine(player, action.yaw)
      case 'touch':
        return this.touches.touch(player, action.id)
      case 'buy':
        return this.touches.buy(player, action.machine, action.choice)
      case 'emote':
        return this.emoting.start(player, action.emote)
    }
  }

  private leave(player: Player) {
    if (!isNear(player.body, EXIT, ACTION_REACH)) return
    if (this.exitKey.turn(player)) return this.openFight()
    if (this.exitOpen) this.escape(player)
  }

  escape(player: Player) {
    player.status = 'left'
    this.emit({ type: 'left', player: player.id })
    this.settle()
  }

  private bringHome(player: Player) {
    if (!isNear(player.body, NEST, ACTION_REACH) || !player.bag.includes('last')) return
    player.bag = player.bag.filter((kind) => kind !== 'last')
    this.finish('home')
  }

  private canHold(player: Player, kind: Hold['kind']) {
    switch (kind) {
      case 'machine':
        return canReturn(player, this.findNearMachine(player.body, REACH))
      case 'ticket':
        return this.lottery !== null && isLotteryOpen(this) && canStake(player, this.findNearMachine(player.body, REACH))
      case 'breaker':
        return isNear(player.body, BREAKER) && !this.powered && !this.finale
      case 'microwave':
        return this.microwave.accepts(player)
      case 'bike':
        return this.theft.accepts(player)
      default:
        return false
    }
  }

  beginHold(player: Player, action: Extract<Action, { type: 'hold' }>) {
    if (this.canHold(player, action.kind)) player.hold = { kind: action.kind, progress: 0, subject: null }
    if (action.kind === 'revive') this.beginRevive(player, action.player)
    if (action.kind === 'trap') this.traps.begin(player, action.trap)
    if (action.kind === 'toy') this.finale?.begin(player, action.toy)
    if (isCardHold(action)) this.descent.begin(player, action)
    if (action.kind === 'objective') this.objectives.current?.begin(player, action.site)
    else if (player.hold && this.isLaden(player)) this.objectives.current?.lower(player)
  }

  private pickUp(player: Player, id: number) {
    const item = this.supplies.items.find((entry) => entry.id === id)
    if (item && isNear(player.body, item)) this.receive(player, item)
  }

  receive(player: Player, item: Item) {
    if (item.kind === 'battery') player.battery = Math.min(1, player.battery + 0.5)
    else if (item.kind === 'note') this.notes.push(item.note)
    else if (!hasRoom(player.bag, item.kind)) {
      this.emit({ type: 'full', player: player.id, kind: item.kind })
      return false
    } else stow(player, item)
    this.supplies.remove(item.id)
    this.emit({ type: 'pickup', player: player.id, kind: item.kind, note: item.note, machine: item.machine })
    if (isBottle(item.kind)) this.noise(player.body, 5)
    return true
  }

  sell(player: Player, good: Good) {
    if (!canBuy(player, this.money, good)) return false
    this.money -= good.price
    return this.receive(player, this.supplies.lay(good.kind, { ...player.body, y: 0 }))
  }

  private useDoor(player: Player, id: number) {
    const door = doors[id]
    if (!door || door.kind === 'lift' || !isNear(player.body, door)) return
    if (this.world.doorLocked[id] && !this.office.admit(player, id)) return this.emit({ type: 'locked', player: player.id })
    const open = !this.world.doorOpen[id]
    if (!open && [...this.players.values()].some((other) => isNear(other.body, door, 0.45))) return
    this.setDoor(id, open, false)
    this.noise(player.body, player.crouched ? 3 : 8)
  }

  private useLift(player: Player, floor: Floor) {
    const door = liftDoorOn(player.body.floor)
    if (!door || !(isInLift(player.body) || (floor === player.body.floor && isNear(player.body, door)))) return
    if (!this.lift.send(floor)) this.emit({ type: 'locked', player: player.id })
  }

  private enterLocker(player: Player, id: number) {
    const locker = lockers[id]
    if (!locker || !canHide(this.world, player.body, locker)) return
    if ([...this.players.values()].some((other) => other.locker === id)) return
    this.monster.sawHide(player, id)
    this.surgeon.sawHide(player)
    this.possession.sawHide(player, id)
    this.lecturer.sawHide(player)
    player.status = 'hidden'
    player.locker = id
    player.speed = 0
    player.hold = null
    this.noise(player.body, 5)
    this.emit({ type: 'locker', player: player.id, locker: id, entered: true })
  }

  private leaveLocker(player: Player) {
    if (player.status !== 'hidden' || player.locker === null) return
    this.releaseLocker(player)
    player.status = 'active'
  }

  sit(player: Player, { x, z, yaw, stand }: Seated & { x: number; z: number }) {
    player.hold = null
    player.speed = 0
    player.seat = { yaw, stand }
    player.body = { floor: stand.floor, x, z }
  }

  rise(player: Player) {
    if (!player.seat) return
    player.body = { ...player.seat.stand }
    player.seat = null
  }

  private releaseLocker(player: Player) {
    if (player.locker === null) return
    player.body = getStepOut(lockers[player.locker])
    this.emit({ type: 'locker', player: player.id, locker: player.locker, entered: false })
    player.locker = null
  }

  private beginRevive(player: Player, subject: string) {
    if (this.canRevive(player, subject)) player.hold = { kind: 'revive', progress: 0, subject }
  }

  private canRevive(player: Player, subject: string) {
    const { body } = player
    const other = this.players.get(subject)
    return other !== undefined && canBeHelped(other, this.night) && (isInPond(body) ? this.diving.isBeside(player, other) : isBeside(body, other.body, ACTION_REACH))
  }

  isReviving(player: Player) {
    return player.hold?.kind === 'revive' && this.canRevive(player, player.hold.subject!)
  }

  private throwBottle(player: Player, taken: ItemKind | null, yaw: number) {
    if (!taken) return
    this.objectives.current?.disturb(player)
    this.throws.start(player, taken === 'cava' || taken === 'printed' ? taken : 'bottle', yaw)
  }

  private placeLaptop(player: Player, yaw: number) {
    if (!player.bag.includes('laptop')) return
    player.bag = player.bag.filter((kind) => kind !== 'laptop')
    this.laptops.place({ floor: player.body.floor, ...this.world.reach(player.body.floor, player.body, yaw, 0.8) }, yaw + Math.PI)
  }

  private drink(player: Player) {
    if (!canDrink(player)) return
    player.bag = player.bag.filter((kind) => kind !== 'drink')
    this.emit({ type: 'drink', player: player.id })
    this.recover(player)
  }

  noise(source: Body, radius: number) {
    if (isUnderground(source) || isInPond(source) || isInReplica(source)) return
    this.monster.hear(source, radius)
    this.surgeon.hear(source, radius)
    this.finale?.hear(source, radius)
  }

  release(player: Player) {
    this.leaveLocker(player)
    this.rise(player)
    player.hold = null
  }

  capture(player: Player, cause: LossReason = 'caught', by?: Catcher) {
    this.release(player)
    const alone = this.taking === 1
    const spared = alone && !this.mercy
    const saved = player.bag.filter((kind) => kind === 'drink')
    const fatal = alone && !spared && saved.length === 0
    player.bag = player.bag.filter((kind) => kind !== 'drink')
    player.status = 'downed'
    const { kind } = nightOn(this.night)
    const longest = hasSecondChances(this.night) ? LAST_BLEED_SECONDS[this.players.size - 1] : BLEED_SECONDS
    const [mercy, bleed] = by === 'surgeon' || kind === 'surgeon' ? [OPERATION_MERCY_SECONDS, Math.min(CUT_BLEED_SECONDS, longest)] : [MERCY_SECONDS, longest]
    player.bleed = spared ? mercy : bleed
    player.recovering = spared
    this.emit({ type: cause, player: player.id, fatal, ...(by && { by }) })
    this.microwave.returnSocks(player)
    if (spared) {
      this.mercy = true
      if (isInPond(player.body)) this.supplies.drop(listLoads(player), player.body)
      else this.supplies.scatterLoads(player.body, listLoads(player), this.supplies.freeSpots())
      this.monster.sate()
      if (this.turns.isShared) this.surgeon.withdraw()
    } else this.supplies.drop(listLoads(player), player.body)
    player.bag = saved
    player.deliveries = []
    this.turns.rest()
    this.settle(cause)
  }

  private settle(reason: LossReason = 'caught') {
    if (this.phase !== 'playing' || this.unharmed().length > 0) return
    const players = [...this.players.values()]
    if (players.some((player) => player.recovering || canDrink(player) || isExpectedBack(player))) return
    const escaped = players.some(hasEscaped)
    if (escaped) this.finish()
    else this.conclude('lost', reason)
  }

  private conclude(phase: 'won' | 'lost', reason: LossReason | null = null) {
    this.phase = phase
    this.loss = reason
    if (phase === 'won') this.banked = this.money
    this.emit({ type: 'over', phase })
  }

  private finish(ending = nightOn(this.night).ending) {
    if (!nightOn(this.night).ending) return this.conclude('won')
    this.lastBottle = 'done'
    this.ending = ending
    this.phase = 'ending'
    this.curtainIn = FALSE_ENDING_SECONDS
    this.surgeon.reset()
    this.lecturer.reset()
    this.emit({ type: 'over', phase: 'ending' })
  }

  private findNearMachine(body: Body, reach = ACTION_REACH) {
    return MACHINES.findIndex((machine) => isMachineOn(this.night, machine) && isNear(body, machine, reach))
  }

  private deposit(player: Player) {
    const machine = this.findNearMachine(player.body)
    const kind = takeReturn(player, machine)
    if (!kind) return
    if (kind === 'last') return this.finish('heir')
    if (isReturnable(kind)) this.money += pantValue[kind]
    const isReached = this.bank(getSackSpace([kind]) || 1)
    this.emit({ type: 'deposit', player: player.id, kind, machine, deposited: this.deposited })
    this.noise(player.body, DEPOSIT_NOISE)
    if (isReached) this.quotaReached()
  }

  private playLottery(player: Player) {
    if (!this.lottery || !isLotteryOpen(this)) return
    const machine = this.findNearMachine(player.body)
    const kind = takeStake(player, machine)
    if (!kind) return
    const won = this.lottery.draw()
    const isReached = this.bank(won)
    this.supplies.replaceBottles()
    this.emit({ type: 'ticket', player: player.id, kind, machine, won })
    this.noise(player.body, won > 0 ? LOTTERY.winNoise : DEPOSIT_NOISE)
    if (isReached) this.quotaReached()
  }

  private bank(bottles: number) {
    const before = this.deposited
    this.deposited += bottles
    return before < this.quota && this.deposited >= this.quota
  }

  credit(amount: number) {
    this.money += amount * pantValue.bottle
    this.rechargeLights()
    if (this.bank(amount)) this.quotaReached()
  }

  douse(seconds: number) {
    for (const player of this.players.values()) player.torchBackAt = this.time + seconds
  }

  ensureCharge(minimumCharge: number) {
    for (const player of this.players.values()) player.battery = Math.max(player.battery, minimumCharge)
  }

  rechargeLights() {
    for (const player of this.standing()) player.battery = Math.min(1, player.battery + 0.25)
  }

  private quotaReached() {
    this.exitKey.offer()
    this.emit({ type: 'quota' })
  }

  offerLastBottle() {
    this.lastBottle = 'loose'
    this.supplies.layHome('last')
    this.emit({ type: 'returned' })
  }

  update(dt: number) {
    let left = Math.min(dt, 1)
    while (left > 1e-6) {
      const step = Math.min(left, MAX_STEP)
      prepareBuilding()
      this.tick(step)
      left -= step
    }
  }

  private tick(dt: number) {
    this.time += dt
    if (this.phase === 'ending') this.breakEnding(dt)
    if (this.phase !== 'playing') return
    const before = this.elapsed
    if (!this.finale) this.elapsed += dt
    for (const player of this.players.values()) this.updatePlayer(player, dt)
    if (this.phase !== 'playing') return
    this.passMilestones(before)
    this.throws.update(dt)
    this.microwave.update(dt)
    this.printer.update(dt)
    this.laptops.update(dt)
    this.theft.update(dt)
    this.office.update(dt)
    this.stench.update(dt)
    this.intrusion.update(dt)
    this.ambush.update(dt)
    this.stalking.update(dt)
    this.lift.update(dt)
    this.monster.update(dt)
    this.abduction.update(dt)
    this.surgeon.update(dt)
    this.follower.update(dt)
    this.guardRobot.update(dt)
    this.turns.update(dt)
    this.drone.update(dt)
    this.kidnapping.update(dt)
    this.possession.update(dt)
    this.lecturer.update(dt)
    this.traps.update(dt)
    this.mimic.update(dt)
    if (this.phase !== 'playing') return
    if (!this.hasTruce) this.director.update(dt)
    if (this.finale) this.finale.update(dt)
    else if (!this.drone.isFlying) this.objectives.update(dt)
    this.guardRobot.bolt.update(dt)
    this.universe.update(dt)
    this.diving.update(dt)
    this.descent.update(dt)
    this.sacks.update(dt)
    this.depths.update(dt)
    this.haunt(dt)
  }

  private passMilestones(before: number) {
    const passed = (moment: number) => before < moment && this.elapsed >= moment
    if (!this.supplies.hasBottles && this.elapsed >= this.rules.arrival) this.layBottles()
    if (passed(this.rules.arrival) && this.monster.state === 'absent') this.monster.arrive()
    if (isBottleNight(this.night) && passed(NIGHT_SECONDS)) this.emit({ type: 'dawn' })
    if (this.elapsed >= (this.rules.blackouts[this.blackoutsPassed] ?? Infinity)) this.blackout()
    if (hasDanger(this.night, 'glimpse') && passed(GLIMPSE_AT)) this.surgeon.glimpse()
  }

  private breakEnding(dt: number) {
    if (this.night === LAST_NIGHT) return
    this.curtainIn -= dt
    if (this.curtainIn <= 0) this.startNight(this.night + 1)
  }

  private onlookers(): OddityPlayer[] {
    return this.standing().map((player) => ({ ...player.body, id: player.id, yaw: player.yaw, light: this.isLit(player) }))
  }

  private haunt(dt: number) {
    if (!this.oddities || !this.pond || !this.penguins) return
    const players = this.onlookers()
    const { body, state } = this.monster
    this.oddities.update(dt, { elapsed: this.elapsed, powered: this.powered, players, monster: state === 'absent' ? null : { ...body, state }, venue: this.objectives.current?.venue })
    for (const event of this.oddities.drain()) this.emit(event)
    this.pond.update(dt, players)
    this.penguins.update(dt, players, state === 'absent' ? null : body)
    const lure = this.oddities.takeLure()
    if (lure) this.monster.investigate(lure)
    this.updateMourners(dt, players)
    this.lookalike.update(dt, players)
    this.touches.update(dt)
    this.cameras.update(dt)
    this.trail.update(dt)
    if (!this.director.isQuiet && !this.hasTruce) this.mishaps.update(dt, players)
  }

  seatSleeper(site: Site) {
    this.oddities?.seatSleeper(site)
  }

  private odditiesNear(viewer?: string) {
    if (this.phase !== 'playing' || !this.oddities) return []
    const body = viewer === undefined ? undefined : this.players.get(viewer)?.body
    const views = this.oddities.view()
    return body ? views.filter((view) => distance(view, body) < ODDITY_RANGE) : views
  }

  private blackout() {
    this.blackoutsPassed++
    this.setPower(false)
  }

  setPower(on: boolean) {
    if (this.powered === on) return
    this.powered = on
    this.emit({ type: 'power', on })
  }

  private isLaden({ id }: Pick<Player, 'id'>) {
    return this.objectives.current?.bearer === id
  }

  isLit({ id, light, battery, torchBackAt, taken }: Pick<Player, 'id' | 'light' | 'battery' | 'torchBackAt' | 'taken'>) {
    return light && taken !== 'possessed' && battery > 0 && this.time >= torchBackAt && !this.isLaden({ id })
  }

  private updateMourners(dt: number, players: OddityPlayer[]) {
    if (!this.mourners) return
    const downed = [...this.players.values()].filter((player) => player.status === 'downed').map((player) => ({ ...player.body, id: player.id, yaw: player.yaw, light: false }))
    this.mourners.update(dt, [...players, ...downed], players.filter(({ id }) => this.players.get(id)?.status === 'active'))
    for (const touch of this.mourners.drain()) {
      this.players.get(touch.player)!.torchBackAt = this.time + MOURNERS.torchSeconds
      this.emit(touch)
      this.monster.investigate({ floor: touch.floor, x: touch.x, z: touch.z })
    }
  }

  private updatePlayer(player: Player, dt: number) {
    const burst = isInPond(player.body) ? SWIM.burst : MOVE_BURST
    player.allowance = Math.min(burst, player.allowance + getBurst(this.ailments(player), burst) * dt)
    player.wounded = Math.max(0, player.wounded - dt)
    player.drugged = Math.max(0, player.drugged - dt)
    player.concussed = Math.max(0, player.concussed - dt)
    player.drunk = Math.max(0, player.drunk - dt)
    player.sheltered = Math.max(0, player.sheltered - dt)
    if (this.isLit(player) && player.status === 'active') player.battery = Math.max(0, player.battery - (dt * this.universe.drain) / BATTERY_SECONDS)
    if (canBeHelped(player, this.night)) {
      const helped = [...this.players.values()].some((other) => other.hold?.kind === 'revive' && other.hold.subject === player.id)
      if (!helped) player.bleed -= dt
      if (player.bleed <= 0) this.expire(player)
    }
    this.walkNoise(player, dt)
    if (player.hold) this.progress(player, player.hold, dt)
  }

  private expire(player: Player) {
    if (player.status === 'dead') this.respawn(player)
    else if (player.recovering) this.recover(player)
    else this.bleedOut(player)
  }

  private bleedOut(player: Player) {
    this.supplies.drop(listLoads(player), player.body)
    Object.assign(player, { status: 'dead', bleed: RESPAWN_SECONDS, bag: [], deliveries: [] })
    this.settle()
  }

  private ailments({ id, held, wounded, drugged }: Player) {
    return { held, wounded: wounded > 0, drugged: drugged > 0, laden: this.isLaden({ id }) }
  }

  giveSecondChances() {
    if (this.players.size === 1) this.mercy = false
    for (const player of this.players.values()) if (player.status === 'dead') this.respawn(player)
  }

  private respawn(player: Player) {
    player.body = this.diving.isOpen ? { ...POND_EDGE } : getStart(player.color)
    player.height = 0
    this.recover(player)
  }

  private recover(player: Player) {
    this.emit({ type: 'revived', player: player.id, spared: player.recovering })
    this.diving.revive(player)
    player.sheltered = SHELTER_SECONDS
    player.wounded = player.drugged = player.concussed = player.drunk = 0
    player.status = 'active'
    player.recovering = false
    player.bleed = 0
    player.battery = Math.max(player.battery, 0.25)
  }

  private walkNoise(player: Player, dt: number) {
    const smoothing = Math.min(1, dt * 6)
    player.speed += (Math.min(SPEED.sprint, player.stride / dt) - player.speed) * smoothing
    player.stride = 0
    if (player.status !== 'active' || this.time % STEP_SECONDS > dt) return
    const clink = player.bag.length * 0.7
    const splash = isFlooded(this.condition, player.body) ? FLOOD_NOISE : 1
    if (this.isLaden(player) && player.speed > SPEED.crouch) this.noise(player.body, (CARRY.noise.step + clink * 0.4) * splash)
    else if (player.speed > SPEED.walk + 0.7) {
      this.objectives.current?.disturb(player)
      this.noise(player.body, (11 + clink) * splash)
    }
    else if (player.speed > SPEED.crouch + 0.4) this.noise(player.body, (3.5 + clink * 0.4) * splash)
  }

  haste({ id, body }: Player) {
    return this.standing().some((other) => other.id !== id && other.status === 'active' && isBeside(other.body, body, TOGETHER.reach)) ? TOGETHER.haste : 1
  }

  private reviveSeconds(subject: string) {
    return this.players.get(subject)?.status === 'dead' ? WAKE_SECONDS : REVIVE_SECONDS
  }

  private getHoldPace(player: Player, { kind, subject }: Hold) {
    if (kind === 'objective') return this.objectives.current?.getSitePace(Number(subject)) ?? 0
    if (kind === 'valve') return this.diving.valvePace(Number(subject))
    if (kind === 'trap') return 1 / this.traps.getSeconds(player, Number(subject))
    if ((kind === 'machine' || kind === 'ticket') && !this.powered) return 0
    return 1 / { machine: DEPOSIT_SECONDS, ticket: LOTTERY.holdSeconds, revive: this.reviveSeconds(subject!), breaker: BREAKER_SECONDS, microwave: MICROWAVE_LOAD_SECONDS, bike: THEFT.holdSeconds, toy: TODDLER.windSeconds, air: AIR.shareSeconds, card: DESCENT.cardSeconds, deck: DESCENT.deckSeconds }[kind]
  }

  private resetBreaker(player: Player) {
    this.setPower(true)
    this.noise(player.body, 26)
  }

  private progress(player: Player, hold: Hold, dt: number) {
    if (hold.kind === 'objective' || hold.kind === 'valve') return
    hold.progress += dt * this.getHoldPace(player, hold) * this.haste(player)
    if (hold.progress < 1) return
    hold.progress = 0
    if (hold.kind === 'machine') {
      this.deposit(player)
      if (!canReturn(player, this.findNearMachine(player.body))) player.hold = null
      return
    }
    player.hold = null
    this.completeHold(player, hold)
  }

  private completeHold(player: Player, hold: Hold) {
    if (hold.kind === 'ticket') return this.playLottery(player)
    if (hold.kind === 'microwave') return this.microwave.use(player)
    if (hold.kind === 'bike') return this.theft.rob(player)
    if (hold.kind === 'air') return this.diving.share(player, hold.subject!)
    if (isCardHold(hold)) return this.descent.complete(player, hold)
    if (hold.kind === 'trap') return this.traps.finish(player, Number(hold.subject))
    if (hold.kind === 'toy') return this.finale?.wind(player, Number(hold.subject))
    if (hold.kind === 'breaker') return this.resetBreaker(player)
    const other = this.players.get(hold.subject!)
    if (other && canBeHelped(other, this.night)) this.recover(other)
  }

  snapshot(viewer?: string): Snapshot {
    const players = [...this.players.values()].map((player): PlayerView => {
      const haste = player.hold ? this.haste(player) : 1
      const { id, name, color, look, body, yaw, pitch, speed, crouched, height, air, light, battery, bag, deliveries, status, locker, bleed, recovering, clung, stench, hold, host, torchBackAt, taken, concussed, drunk, seat } = player
      return {
        id,
        name,
        color,
        look,
        ...body,
        yaw,
        pitch,
        speed,
        crouched,
        height,
        air,
        light: this.isLit({ id, light, battery, torchBackAt, taken }),
        battery,
        bag: [...bag],
        deliveries: [...deliveries],
        status,
        locker,
        bleed,
        recovering,
        ...this.ailments(player),
        clung,
        taken,
        seat: seat && seat.yaw,
        concussed: Math.ceil(concussed),
        drunk: Math.ceil(drunk),
        stench,
        hold: hold && { ...hold, pace: this.getHoldPace(player, hold) * haste, isShared: haste > 1 },
        emote: this.isLaden(player) ? null : this.emoting.getView(player),
        host,
      }
    })
    return {
      time: this.time,
      phase: this.phase,
      mode: this.mode,
      night: this.night,
      variant: (this.seed ^ (this.night * 0x3c6ef372)) >>> 0,
      elapsed: this.elapsed,
      quota: this.quota,
      stash: this.stash,
      condition: this.condition,
      deposited: this.deposited,
      prize: this.lottery?.prize ?? 0,
      money: this.money,
      powered: this.powered,
      exitOpen: this.exitOpen,
      players,
      monster: this.monster.view(),
      bike: { ...this.monster.bike, isLooted: this.theft.isLooted },
      loss: this.loss,
      ending: this.ending,
      objective: this.phase === 'playing' ? this.objectives.view(viewer) : null,
      oddities: this.odditiesNear(viewer),
      mourners: this.mourners?.view() ?? [],
      lookalike: this.phase === 'playing' ? this.lookalike.view() : null,
      pond: this.phase === 'playing' ? (this.pond?.view() ?? null) : null,
      penguins: this.phase === 'playing' ? (this.penguins?.view() ?? null) : null,
      lift: this.lift.view(),
      surgeon: this.surgeon.view(),
      follower: this.follower.view(viewer),
      chill: this.follower.getChill(viewer),
      guardRobot: this.guardRobot.view(),
      drone: this.drone.view(),
      possession: this.phase === 'playing' ? this.possession.view() : null,
      lecturer: this.lecturer.view(),
      traps: this.traps.view(),
      finale: this.finale?.view() ?? null,
      microwave: this.microwave.view(),
      printer: this.printer.view(),
      laptops: this.laptops.view(),
      universe: this.universe.view(viewer),
      dive: this.phase === 'playing' ? this.diving.view() : null,
      descent: this.descent.view(viewer),
      depths: this.phase === 'playing' ? this.depths.view(viewer) : null,
      lookout: this.lookouts.view(viewer),
      marks: this.lookouts.visibleMarks(viewer),
    }
  }

  worldState(): WorldState {
    return { revision: this.worldRevision, doors: [...this.world.doorOpen], locked: [...this.world.doorLocked], shutters: [...this.world.shutters], items: this.supplies.items, notes: [...this.notes] }
  }

  get worldRevision() {
    return this.revision + this.supplies.revision
  }
}

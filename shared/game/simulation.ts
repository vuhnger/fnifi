import { Abduction } from '../monster/abduction.ts'
import { chooseLocks } from '../map/breaches.ts'
import { type Door, type Floor, isMachineOn, isOutOfReach, isUnderground, EXIT, FLOOR_HEIGHT, INWARD_YAW, MACHINE, MACHINES, NEST, SOCKS, START, doors, heightAt } from '../map/building.ts'
import { Cameras } from '../player/camera.ts'
import { type Load, Dispatcher, canReturn, listLoads, stow, takeAnyBottle, takeKind, takeReturn } from '../player/deliveries.ts'
import { Depths } from '../oddities/depths.ts'
import { Director } from './director.ts'
import { startFight } from '../objectives/fight.ts'
import { Drone } from '../monster/drone.ts'
import type { Finale } from '../objectives/finale.ts'
import { type Spot, lockers } from '../map/furniture/furniture.ts'
import { Intrusion } from '../monster/intrusion.ts'
import { Invigilator } from '../monster/invigilator.ts'
import { Kidnapping } from '../monster/kidnapping.ts'
import { Laptops } from '../objects/laptops.ts'
import { Lift, isInLift, liftDoorOn } from '../objects/lift.ts'
import { canHide, inFrontOf } from '../player/hiding.ts'
import { type Look, seatLook } from '../player/look.ts'
import { Lookalike } from '../oddities/lookalike.ts'
import { distance } from '../common/math.ts'
import { Microwave } from '../objects/microwave.ts'
import { Mimic } from '../monster/mimic.ts'
import { Mishaps } from '../oddities/mishaps.ts'
import { Monster } from '../monster/monster.ts'
import { Mourners } from '../oddities/mourners.ts'
import { isOpenOn } from '../map/nav.ts'
import { Objectives, isForObjective } from '../objectives/objectives.ts'
import { Oddities } from '../oddities/oddities.ts'
import type { OddityPlayer, Site } from '../oddities/oddity.ts'
import { VIEW_CONE, isFacing } from '../oddities/oddityBehaviours.ts'
import { Penguins } from '../oddities/penguins.ts'
import { Possession } from '../monster/possession.ts'
import { Pond } from '../oddities/pond.ts'
import { hasEscaped, isExpectedBack, isTakingPart, markAway, markBack, passHost, rejoin } from './presence.ts'
import { type Rng, createRng, pick, shuffled } from '../common/rng.ts'
import {
  type Item,
  type ItemKind,
  type ThrownKind,
  ACTION_REACH,
  BATTERIES,
  BATTERY_SECONDS,
  BLEED_SECONDS,
  BREAKER,
  BREAKER_SECONDS,
  CARRY,
  CAVA,
  CUT_BLEED_SECONDS,
  DEPOSIT_SECONDS,
  FALSE_ENDING_SECONDS,
  GLIMPSE,
  JUMP,
  LENIENT_RADIUS,
  MAX_PLAYERS,
  MAX_STEP,
  MERCY_SECONDS,
  OPERATION_MERCY_SECONDS,
  MICROWAVE_LOAD_SECONDS,
  MOURNERS,
  MOVE_BURST,
  FIGHT_NIGHT,
  LAST_BLEED_SECONDS,
  LAST_NIGHT,
  NIGHT_SECONDS,
  REACH,
  REMAINS_AFTER_NIGHT,
  RESPAWN_SECONDS,
  REVIVE_SECONDS,
  SHELTER_SECONDS,
  SPARE_BOTTLES,
  SPEED,
  SURGEON_NIGHT,
  THEFT,
  GUARD_ROBOT,
  bottleKinds,
  burstOf,
  canWakeAgain,
  gadgetShelves,
  hasRoom,
  isBottle,
  isBottleNight,
  isReturnable,
  isTowerSpot,
  itemSpots,
  liftBetween,
  pantValue,
  quotaFor,
  rulesFor,
  sackedIn,
} from './rules.ts'
import { type StashArea, chooseBottleSpots, stashOn } from './stash.ts'
import { Shouting } from '../player/shouts.ts'
import { FilamentPrinter } from '../objects/filamentPrinter.ts'
import { Emoting } from '../player/emotes.ts'
import { startLastNight } from '../objectives/lastNight.ts'
import { startSixthNight } from '../objectives/sixthNight.ts'
import { type Action, type Catcher, type Correction, type Ending, type GameEvent, type Hold, type Input, type LossReason, type Phase, type PlayerStatus, type PlayerView, type Snapshot, type WorldState, canDrink, isUnharmed } from './state.ts'
import { ExitKey } from '../objects/exitKey.ts'
import { Sacks } from '../objects/sacks.ts'
import { Stench } from '../monster/stench.ts'
import { Surgeon } from '../monster/surgeon.ts'
import { StudentOffice } from '../objects/studentOffice.ts'
import { Theft } from '../player/theft.ts'
import { Touches } from '../objects/touch.ts'
import { Trail } from '../player/trail.ts'
import { Traps } from '../objects/traps.ts'
import { Turns } from '../monster/turns.ts'
import { Universe } from '../objectives/voyage.ts'
import { GuardRobot } from '../monster/guardRobot.ts'
import { gap } from '../monster/walker.ts'
import { type Body, type Shutter, World, isBeside } from '../map/world.ts'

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
}

type Seated = { yaw: number; stand: Body }
type Flight = { x: number; z: number; floor: Floor; dirX: number; dirZ: number; left: number; owner: string; kind: ThrownKind }

const THROW_SPEED = 11
const STEP_SECONDS = 0.45
const ODDITY_RANGE = 60
const handsNeeded: ReadonlySet<Action['type']> = new Set<Action['type']>(['locker', 'throw', 'cava', 'printed', 'place', 'snap', 'shine', 'emote'])

const homes = {
  last: { floor: MACHINE.floor, x: MACHINE.x + Math.sin(MACHINE.yaw) * 1.3, y: 0, z: MACHINE.z + 0.3 },
  socks: SOCKS,
}

const startOf = (color: number): Body => ({ floor: START.floor, x: START.x + (color - (MAX_PLAYERS - 1) / 2) * 0.9, z: START.z })
const isNear = (a: Body, b: Body, reach = REACH) => gap(a, b) <= reach

type Place = Pick<Item, 'floor' | 'x' | 'y' | 'z'>

export class Simulation {
  readonly world = new World()
  readonly players = new Map<string, Player>()
  readonly monster: Monster
  readonly surgeon: Surgeon
  readonly invigilator: Invigilator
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
  private readonly touches = new Touches(this)
  private readonly cameras = new Cameras(this)
  private readonly trail = new Trail(this)
  private readonly mishaps = new Mishaps(this)
  private readonly intrusion = new Intrusion(this)
  private readonly mimic: Mimic
  private readonly lookalike: Lookalike
  readonly abduction: Abduction
  readonly kidnapping: Kidnapping
  readonly possession: Possession
  readonly lift = new Lift(this)
  readonly universe: Universe
  private readonly exitKey = new ExitKey(this)
  readonly sacks = new Sacks(this)
  private readonly depths: Depths
  items: Item[] = []
  notes: number[] = []
  phase: Phase = 'lobby'
  night = 1
  elapsed = 0
  time = 0
  quota = 0
  stash: StashArea | null = null
  deposited = 0
  money = 0
  powered = true
  lastBottle: 'none' | 'loose' | 'done' = 'none'
  loss: LossReason | null = null
  ending: Ending | null = null
  mercy = false
  finale: Finale | null = null

  private dispatcher!: Dispatcher
  private hasBottles = false
  private readonly seed: number
  locks: readonly boolean[] = []
  private readonly rng: Rng
  oddities: Oddities | null = null
  private mourners: Mourners | null = null
  private pond: Pond | null = null
  private penguins: Penguins | null = null
  private events: GameEvent[] = []
  private flights: Flight[] = []
  private revision = 0
  private nextItem = 1
  private blackoutsPassed = 0
  private banked = 0
  private curtainIn = 0

  constructor(seed: number) {
    this.seed = seed
    this.rng = createRng(seed)
    this.monster = new Monster(this, this.rng, seed)
    this.theft = new Theft(this, this.rng)
    const surgeonRng = createRng((seed ^ 0x51f15e) >>> 0)
    this.surgeon = new Surgeon(this, surgeonRng)
    this.traps = new Traps(this, surgeonRng)
    this.invigilator = new Invigilator(this, createRng((seed ^ 0x1b56c4e9) >>> 0))
    this.guardRobot = new GuardRobot(this, createRng((seed ^ 0x3a7c41d) >>> 0))
    this.drone = new Drone(this, createRng((seed ^ 0x6d2b79f5) >>> 0))
    this.director = new Director(this, createRng(~seed))
    this.mimic = new Mimic(this, seed + 1)
    this.lookalike = new Lookalike(this, seed + 2)
    this.abduction = new Abduction(this, seed + 3)
    this.kidnapping = new Kidnapping(this)
    this.possession = new Possession(this, createRng((seed ^ 0x3b9aca07) >>> 0))
    this.objectives = new Objectives(this, createRng((seed ^ 0x9e3779b9) >>> 0))
    this.universe = new Universe(this, (seed ^ 0x5bd1e995) >>> 0)
    this.depths = new Depths(this, (seed ^ 0x6c8e9cf5) >>> 0)
  }

  get rules() {
    return rulesFor(this.night, this.taking)
  }

  private get taking() {
    return [...this.players.values()].filter(isTakingPart).length
  }

  get exitOpen() {
    if (!isBottleNight(this.night)) return this.finale?.opensExit ?? false
    return this.deposited >= this.quota && (this.night === FIGHT_NIGHT ? this.lastBottle === 'done' : !this.exitKey.isLocked)
  }

  get hasTruce() {
    return this.possession.isActive || this.kidnapping.isActive || (this.objectives.current?.needsPeace ?? false)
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
    for (const load of listLoads(player)) this.drop(load, this.universe.returnFrom(player.body))
    this.players.delete(id)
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
      body: startOf(color),
      yaw: INWARD_YAW,
      pitch: 0,
      speed: 0,
      crouched: false,
      height: 0,
      light: true,
      battery: 1,
      bag: [] as ItemKind[],
      deliveries: [] as number[],
      status: 'active' as PlayerStatus,
      locker: null,
      bleed: 0,
      held: false,
      wounded: 0,
      drugged: 0,
      taken: null,
      seat: null,
      concussed: 0,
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
    this.quota = quotaFor(this.night, this.players.size)
    this.stash = stashOn(this.seed, this.night, this.players.size)
    this.powered = true
    this.blackoutsPassed = 0
    this.lastBottle = 'none'
    this.loss = null
    this.ending = null
    this.mercy = false
    this.finale = null
    this.flights = []
    this.clearThreats()
    this.director.reset()
    this.intrusion.reset()
    this.world.shutters = []
    this.locks = chooseLocks(this.seed, this.night)
    this.locks.forEach((isLocked, id) => {
      this.world.doorLocked[id] = isLocked
      this.world.doorOpen[id] = !isLocked && (id >= doors.length || this.rng() < 0.3)
    })
    this.office.lock()
    this.lift.reset()
    this.universe.reset()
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
    this.scatter()
    this.office.stock((this.seed ^ (this.night * 0x27d4eb2f)) >>> 0)
    this.exitKey.reset((this.seed ^ (this.night * 0x2f6e2b1)) >>> 0)
    this.sacks.reset()
    this.revision++
    this.traps.leaveRemains(this.night - REMAINS_AFTER_NIGHT, isBottleNight(this.night) ? this.freeSpots() : [])
    this.emit({ type: 'night', night: this.night })
    if (this.night === SURGEON_NIGHT) this.finale = startSixthNight(this)
    if (this.night === LAST_NIGHT) this.finale = startLastNight(this)
  }

  toLobby() {
    this.phase = 'lobby'
    this.universe.forget()
    this.gather()
    this.clearThreats()
  }

  private gather() {
    for (const player of this.players.values()) rejoin(player, this.fresh(player.color))
  }

  private clearThreats() {
    for (const threat of [this.monster, this.theft, this.microwave, this.printer, this.laptops, this.stench, this.surgeon, this.invigilator, this.guardRobot, this.drone, this.turns, this.traps, this.shouting, this.emoting, this.mimic, this.lookalike, this.abduction, this.depths, this.kidnapping, this.possession]) threat.reset()
  }

  proceed(id: string) {
    if (!this.players.get(id)?.host) return
    if (this.phase === 'lobby') this.startNight(1)
    else if (this.phase === 'lost') this.retry()
    else if (this.phase === 'won') this.startNight(this.night + 1)
    else if (this.phase === 'ending' && this.night === FIGHT_NIGHT) this.startNight(this.night + 1)
    else if (this.phase === 'ending') this.toLobby()
  }

  private retry() {
    const isRematch = this.finale !== null && isBottleNight(this.night)
    this.startNight(this.night)
    if (!isRematch) return
    this.layBottles()
    this.deposited = this.quota
    this.finale = startFight(this)
  }

  private scatter() {
    this.items = []
    this.dispatcher = new Dispatcher(createRng((this.seed ^ (this.night * 0x6c8e9cf5)) >>> 0), this.night)
    this.hasBottles = false
    const batteries = BATTERIES.always + BATTERIES.perPlayer * this.players.size
    const spots = this.spreadSpots()
    const reserved = new Set(chooseBottleSpots(this.stash, spots, this.quota))
    const free = spots.filter((spot) => !reserved.has(spot))
    let index = 0
    for (let i = 0; i < batteries; i++) this.lay('battery', free[index++])
    for (const note of [this.night * 2 - 1, this.night * 2]) if (!this.notes.includes(note)) this.lay('note', free[index++], note)
    if (isBottleNight(this.night)) this.lay('socks', homes.socks)
    this.scatterGadgets(free.slice(index))
  }

  layBottles() {
    this.hasBottles = true
    const watchers = this.onlookers()
    const byView = Map.groupBy(this.spreadSpots(), (spot) => watchers.some((player) => isFacing(this.world, player, spot, Infinity, VIEW_CONE)))
    const spots = [false, true].flatMap((isSeen) => byView.get(isSeen) ?? [])
    for (const spot of chooseBottleSpots(this.stash, spots, this.quota)) this.lay(pick(this.rng, bottleKinds), spot)
    this.sacks.stock((this.seed ^ (this.night * 0x165667b1)) >>> 0)
    this.revision++
  }

  private spreadSpots() {
    const perRoom = new Map<string, number>()
    return shuffled(this.rng, this.freeSpots())
      .map((spot) => {
        const key = `${spot.floor}${spot.room}`
        const order = perRoom.get(key) ?? 0
        perRoom.set(key, order + 1)
        return { spot, order }
      })
      .sort((a, b) => a.order - b.order)
      .map(({ spot }) => spot)
  }

  freeSpots() {
    return itemSpots.filter((spot) => isOpenOn(this.night, spot) && !this.items.some((item) => isNear(item, spot, 0.1)))
  }

  restock(kind: ItemKind, count: number) {
    const missing = count - this.items.filter((item) => item.kind === kind).length
    if (missing > 0) this.spread(kind, missing)
  }

  private spread(kind: ItemKind, count: number) {
    for (const spot of shuffled(this.rng, this.freeSpots()).slice(0, count)) this.lay(kind, spot)
  }

  address(kind: ItemKind, from: Body): Load {
    return { kind, machine: isBottle(kind) ? this.dispatcher.choose(from) : null }
  }

  lay(kind: ItemKind, spot: Place, note = 0) {
    this.put(this.address(kind, spot), spot, note)
  }

  private put(load: Load, { floor, x, y, z }: Place, note = 0) {
    this.items.push({ id: this.nextItem++, ...load, floor, x, y, z, note })
    this.revision++
  }

  private scatterGadgets(spots: Spot[]) {
    const inTower = spots.filter(isTowerSpot)
    const elsewhere = spots.filter((spot) => !isTowerSpot(spot))
    for (const kinds of gadgetShelves) {
      const kindAt = (index: number) => kinds[index % kinds.length]!
      for (const spot of elsewhere.splice(0, 1)) this.lay(kindAt(this.night), spot)
      for (const [index, spot] of inTower.splice(0, 1 + Math.ceil(this.players.size / 2)).entries()) this.lay(kindAt(index), spot)
    }
  }

  confiscate(player: Player) {
    const taken = listLoads(player).filter(({ kind }) => isBottle(kind))
    player.bag = player.bag.filter((kind) => !isBottle(kind))
    player.deliveries = []
    if (player.hold?.kind === 'machine') player.hold = null
    this.scatterFrom(player, taken, this.freeSpots().filter((spot) => gap(spot, player.body) > GUARD_ROBOT.scatterDistance))
    return taken.length
  }

  private scatterFrom(player: Player, loads: readonly Load[], free: readonly Spot[]) {
    const spots = shuffled(this.rng, free)
    for (const load of loads) {
      const spot = load.kind === 'last' || load.kind === 'socks' ? homes[load.kind] : load.kind === 'key' ? null : spots.pop()
      if (spot) this.put(load, spot)
      else this.drop(load, player.body)
    }
    this.revision++
  }

  private drop(load: Load, body: Body) {
    const angle = this.rng() * Math.PI * 2
    const at = this.world.reach(body.floor, body, angle, 0.7)
    this.put(load, { floor: body.floor, x: at.x, y: heightAt(body.floor, at.x, at.z) - body.floor * FLOOR_HEIGHT, z: at.z })
  }

  removeItem(id: number) {
    this.items = this.items.filter((item) => item.id !== id)
    this.revision++
  }

  private countBottles() {
    const loose = this.items.filter((item) => isBottle(item.kind)).length
    const carried = [...this.players.values()].reduce((sum, player) => sum + player.bag.filter(isBottle).length, 0)
    return loose + carried
  }

  canSpareBottle() {
    return this.countBottles() > (this.quota - this.deposited) * 1.3 + 1
  }

  private replaceSmashed() {
    const missing = this.quota - this.deposited + SPARE_BOTTLES - this.countBottles()
    if (this.hasBottles && !this.finale && missing > 0) this.spread('bottle', missing)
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
    this.invigilator.reroute()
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

  applyInput(id: string, input: Input): Correction | null {
    const player = this.players.get(id)
    if (!player) return null
    if (player.taken !== 'possessed') {
      const { yaw, pitch, crouched, light } = input
      Object.assign(player, { yaw, pitch, crouched, light })
    }
    const canMove = this.phase === 'playing' && player.status === 'active' && !player.held && !player.taken && !player.seat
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
    else if (action.type === 'struggle') this.possession.struggle(player)
    else if (player.taken === 'possessed') return true
    else if (action.type === 'shout') this.shouting.shout(player, action.call)
    else if (action.type === 'rise' && !this.kidnapping.isActive) this.rise(player)
    else return false
    return true
  }

  act(id: string, action: Action) {
    const player = this.players.get(id)
    if (!player || this.phase !== 'playing') return
    if (this.actRestrained(player, action) || player.taken || player.seat) return
    if (action.type === 'drink') return this.drink(player)
    if (!this.canDo(player, action)) return
    if (isForObjective(action)) return this.objectives.act(player, action)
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
      case 'emote':
        return this.emoting.start(player, action.emote)
    }
  }

  private leave(player: Player) {
    if (!isNear(player.body, EXIT, ACTION_REACH)) return
    if (this.exitKey.turn(player)) return this.unlock()
    if (!this.exitOpen) return
    player.status = 'left'
    this.emit({ type: 'left', player: player.id })
    this.settle()
  }

  private unlock() {
    if (this.night === FIGHT_NIGHT) this.finale = startFight(this)
  }

  private bringHome(player: Player) {
    if (!isNear(player.body, NEST, ACTION_REACH) || !player.bag.includes('last')) return
    player.bag = player.bag.filter((kind) => kind !== 'last')
    this.finish('home')
  }

  private beginHold(player: Player, action: Extract<Action, { type: 'hold' }>) {
    if (action.kind === 'machine' && canReturn(player, this.machineBy(player.body, REACH))) player.hold = { kind: 'machine', progress: 0, subject: null }
    if (action.kind === 'breaker' && isNear(player.body, BREAKER) && !this.powered && !this.finale) player.hold = { kind: 'breaker', progress: 0, subject: null }
    if (action.kind === 'microwave' && this.microwave.accepts(player)) player.hold = { kind: 'microwave', progress: 0, subject: null }
    if (action.kind === 'bike' && this.theft.accepts(player)) player.hold = { kind: 'bike', progress: 0, subject: null }
    if (action.kind === 'revive') this.beginRevive(player, action.player)
    if (action.kind === 'trap') this.traps.begin(player, action.trap)
    if (action.kind === 'objective') this.objectives.current?.begin(player, action.site)
    else if (player.hold && this.isLaden(player)) this.objectives.current?.lower(player)
  }

  private pickUp(player: Player, id: number) {
    const item = this.items.find((entry) => entry.id === id)
    if (item && isNear(player.body, item)) this.receive(player, item)
  }

  receive(player: Player, item: Item) {
    if (item.kind === 'battery') player.battery = Math.min(1, player.battery + 0.5)
    else if (item.kind === 'note') this.notes.push(item.note)
    else if (!hasRoom(player.bag, item.kind)) {
      this.emit({ type: 'full', player: player.id, kind: item.kind })
      return false
    } else stow(player, item)
    this.removeItem(item.id)
    this.emit({ type: 'pickup', player: player.id, kind: item.kind, note: item.note, machine: item.machine })
    if (isBottle(item.kind)) this.noise(player.body, 5)
    return true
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
    player.body = inFrontOf(lockers[player.locker])
    this.emit({ type: 'locker', player: player.id, locker: player.locker, entered: false })
    player.locker = null
  }

  private beginRevive(player: Player, subject: string) {
    if (this.canRevive(player, subject)) player.hold = { kind: 'revive', progress: 0, subject }
  }

  private canRevive({ body }: Player, subject: string) {
    const other = this.players.get(subject)
    return other?.status === 'downed' && isBeside(body, other.body, ACTION_REACH)
  }

  private isReviving(player: Player) {
    return player.hold?.kind === 'revive' && this.canRevive(player, player.hold.subject!)
  }

  private throwBottle(player: Player, taken: ItemKind | null, yaw: number) {
    if (!taken) return
    const kind = taken === 'cava' || taken === 'printed' ? taken : 'bottle'
    this.objectives.current?.disturb(player)
    const { floor, x, z } = player.body
    const end = this.world.reach(floor, { x, z }, yaw, 13)
    const distance = Math.hypot(end.x - x, end.z - z)
    this.flights.push({ floor, x, z, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), left: distance, owner: player.id, kind })
    this.emit({ type: 'throw', player: player.id, floor, x, y: 1.4, z, toX: end.x, toZ: end.z, seconds: distance / THROW_SPEED, kind })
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

  private fly(dt: number) {
    for (const flight of this.flights) {
      const travelled = Math.min(flight.left, THROW_SPEED * dt)
      flight.x += flight.dirX * travelled
      flight.z += flight.dirZ * travelled
      flight.left -= travelled
      const hit = this.strike(flight)
      if (hit || this.drone.intercept(flight)) {
        flight.left = 0
      } else if (flight.left <= 0 && !isUnderground(flight)) {
        this.monster.distract(flight)
        this.noise(flight, 22)
      }
      if (flight.left > 0) continue
      this.emit({ type: 'smash', floor: flight.floor, x: flight.x, z: flight.z, hit, kind: flight.kind })
      this.replaceSmashed()
    }
    this.flights = this.flights.filter((flight) => flight.left > 0)
  }

  private strike(flight: Flight) {
    if (this.possession.isActive && isNear(this.possession.body, flight, 0.85)) return this.possession.stun(flight.kind === 'cava')
    if (this.surgeon.state !== 'absent' && isNear(this.surgeon.body, flight, 0.85)) return this.surgeon.strikeBack(flight.owner, flight.kind)
    if (this.monster.state === 'absent' || !isNear(this.monster.body, flight, 0.85)) return false
    if (flight.kind === 'printed') return true
    this.monster.stun(flight.kind === 'cava' ? CAVA.stunSeconds : undefined)
    if (flight.kind !== 'cava') return true
    this.monster.cripple()
    this.finale?.hurt()
    return true
  }

  noise(source: Body, radius: number) {
    if (isUnderground(source)) return
    this.monster.hear(source, radius)
    this.surgeon.hear(source, radius)
    this.invigilator.hear(source, radius)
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
    const longest = this.night === LAST_NIGHT ? LAST_BLEED_SECONDS[this.players.size - 1] : BLEED_SECONDS
    const [mercy, bleed] = by === 'surgeon' || this.night === SURGEON_NIGHT ? [OPERATION_MERCY_SECONDS, Math.min(CUT_BLEED_SECONDS, longest)] : [MERCY_SECONDS, longest]
    player.bleed = spared ? mercy : bleed
    player.recovering = spared
    this.emit({ type: cause, player: player.id, fatal, ...(by && { by }) })
    this.microwave.returnFrom(player)
    if (spared) {
      this.mercy = true
      this.scatterFrom(player, listLoads(player), this.freeSpots())
      this.monster.sate()
      this.invigilator.leave()
      if (this.turns.isShared) this.surgeon.withdraw()
    } else for (const load of listLoads(player)) this.drop(load, player.body)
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
    if (escaped && this.night === LAST_NIGHT) return this.finish('morning')
    this.conclude(escaped ? 'won' : 'lost', reason)
  }

  private conclude(phase: 'won' | 'lost', reason: LossReason) {
    this.phase = phase
    this.loss = phase === 'lost' ? reason : null
    if (phase === 'won') this.banked = this.money
    this.emit({ type: 'over', phase })
  }

  private finish(ending: Ending) {
    this.lastBottle = 'done'
    this.ending = ending
    this.phase = 'ending'
    this.curtainIn = FALSE_ENDING_SECONDS
    this.surgeon.reset()
    this.emit({ type: 'over', phase: 'ending' })
  }

  private machineBy(body: Body, reach = ACTION_REACH) {
    return MACHINES.findIndex((machine) => isMachineOn(this.night, machine) && isNear(body, machine, reach))
  }

  private deposit(player: Player) {
    const machine = this.machineBy(player.body)
    const kind = takeReturn(player, machine)
    if (!kind) return
    if (kind === 'last') return this.finish('heir')
    if (isReturnable(kind)) this.money += pantValue[kind]
    const isReached = this.bank(sackedIn([kind]) || 1)
    this.emit({ type: 'deposit', player: player.id, kind, machine, deposited: this.deposited })
    this.noise(player.body, 22)
    if (isReached) this.quotaReached()
  }

  private bank(bottles: number) {
    const before = this.deposited
    this.deposited += bottles
    return before < this.quota && this.deposited >= this.quota
  }

  credit(amount: number) {
    this.money += amount * pantValue.bottle
    for (const player of this.standing()) player.battery = Math.min(1, player.battery + 0.25)
    if (this.bank(amount)) this.quotaReached()
  }

  private quotaReached() {
    this.exitKey.offer()
    this.emit({ type: 'quota' })
  }

  offerLastBottle() {
    this.lastBottle = 'loose'
    this.lay('last', homes.last)
    this.emit({ type: 'returned' })
  }

  update(dt: number) {
    let left = Math.min(dt, 1)
    while (left > 1e-6) {
      const step = Math.min(left, MAX_STEP)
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
    this.fly(dt)
    this.microwave.update(dt)
    this.printer.update(dt)
    this.laptops.update(dt)
    this.theft.update(dt)
    this.office.update(dt)
    this.stench.update(dt)
    this.intrusion.update(dt)
    this.lift.update(dt)
    this.monster.update(dt)
    this.abduction.update(dt)
    this.surgeon.update(dt)
    this.invigilator.update(dt)
    this.guardRobot.update(dt)
    this.turns.update(dt)
    this.drone.update(dt)
    this.kidnapping.update(dt)
    this.possession.update(dt)
    this.traps.update(dt)
    this.mimic.update(dt)
    if (this.phase !== 'playing') return
    if (!this.hasTruce) this.director.update(dt)
    if (this.finale) this.finale.update(dt)
    else if (!this.drone.isFlying) this.objectives.update(dt)
    this.guardRobot.bolt.update(dt)
    this.universe.update(dt)
    this.sacks.update(dt)
    this.depths.update(dt)
    this.haunt(dt)
  }

  private passMilestones(before: number) {
    const passed = (moment: number) => before < moment && this.elapsed >= moment
    if (!this.hasBottles && this.elapsed >= this.rules.arrival) this.layBottles()
    if (passed(this.rules.arrival) && this.monster.state === 'absent') this.monster.arrive()
    if (isBottleNight(this.night) && passed(NIGHT_SECONDS)) this.emit({ type: 'dawn' })
    if (this.elapsed >= (this.rules.blackouts[this.blackoutsPassed] ?? Infinity)) this.blackout()
    if (this.night >= GLIMPSE.fromNight && passed(GLIMPSE.at)) this.surgeon.glimpse()
  }

  private breakEnding(dt: number) {
    if (this.night !== FIGHT_NIGHT) return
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
    player.allowance = Math.min(MOVE_BURST, player.allowance + burstOf(this.ailments(player)) * dt)
    player.wounded = Math.max(0, player.wounded - dt)
    player.drugged = Math.max(0, player.drugged - dt)
    player.concussed = Math.max(0, player.concussed - dt)
    player.sheltered = Math.max(0, player.sheltered - dt)
    if (this.isLit(player) && player.status === 'active') player.battery = Math.max(0, player.battery - (dt * this.universe.drain) / BATTERY_SECONDS)
    if (player.status === 'downed') {
      const helped = [...this.players.values()].some((other) => other.hold?.kind === 'revive' && other.hold.subject === player.id)
      if (!helped) player.bleed -= dt
      if (player.bleed <= 0 && player.recovering) this.recover(player)
      else if (player.bleed <= 0) this.bleedOut(player)
    } else if (player.status === 'dead' && canWakeAgain(this.night)) {
      player.bleed -= dt
      if (player.bleed <= 0) this.respawn(player)
    }
    this.walkNoise(player, dt)
    if (player.hold) this.progress(player, player.hold, dt)
  }

  private bleedOut(player: Player) {
    for (const load of listLoads(player)) this.drop(load, player.body)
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
    player.body = startOf(player.color)
    this.recover(player)
  }

  private recover(player: Player) {
    this.emit({ type: 'revived', player: player.id, spared: player.recovering })
    player.sheltered = SHELTER_SECONDS
    player.wounded = player.drugged = player.concussed = 0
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
    if (this.isLaden(player) && player.speed > SPEED.crouch) this.noise(player.body, CARRY.noise.step + clink * 0.4)
    else if (player.speed > SPEED.walk + 0.7) {
      this.objectives.current?.disturb(player)
      this.noise(player.body, 11 + clink)
    }
    else if (player.speed > SPEED.crouch + 0.4) this.noise(player.body, 3.5 + clink * 0.4)
  }

  private paceOf(player: Player, { kind, subject }: Hold) {
    if (kind === 'objective') return this.objectives.current?.paceOf(Number(subject)) ?? 0
    if (kind === 'trap') return 1 / this.traps.secondsFor(player, Number(subject))
    if (kind === 'machine' && !this.powered) return 0
    return 1 / { machine: DEPOSIT_SECONDS, revive: REVIVE_SECONDS, breaker: BREAKER_SECONDS, microwave: MICROWAVE_LOAD_SECONDS, bike: THEFT.holdSeconds }[kind]
  }

  private progress(player: Player, hold: Hold, dt: number) {
    if (hold.kind === 'objective') return
    hold.progress += dt * this.paceOf(player, hold)
    if (hold.progress < 1) return
    hold.progress = 0
    if (hold.kind === 'machine') {
      this.deposit(player)
      if (!canReturn(player, this.machineBy(player.body))) player.hold = null
      return
    }
    player.hold = null
    if (hold.kind === 'microwave') return this.microwave.use(player)
    if (hold.kind === 'bike') return this.theft.rob(player)
    if (hold.kind === 'trap') return this.traps.finish(player, Number(hold.subject))
    if (hold.kind === 'breaker') {
      this.setPower(true)
      this.noise(player.body, 26)
      return
    }
    const other = this.players.get(hold.subject!)
    if (other?.status !== 'downed') return
    this.recover(other)
  }

  snapshot(viewer?: string): Snapshot {
    const players = [...this.players.values()].map((player): PlayerView => {
      const { id, name, color, look, body, yaw, pitch, speed, crouched, height, light, battery, bag, deliveries, status, locker, bleed, recovering, stench, hold, host, torchBackAt, taken, concussed, seat } = player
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
        light: this.isLit({ id, light, battery, torchBackAt, taken }),
        battery,
        bag: [...bag],
        deliveries: [...deliveries],
        status,
        locker,
        bleed,
        recovering,
        ...this.ailments(player),
        taken,
        seat: seat && seat.yaw,
        concussed: Math.ceil(concussed),
        stench,
        hold: hold && { ...hold, pace: this.paceOf(player, hold) },
        emote: this.isLaden(player) ? null : this.emoting.viewOf(player),
        host,
      }
    })
    return {
      time: this.time,
      phase: this.phase,
      night: this.night,
      variant: (this.seed ^ (this.night * 0x3c6ef372)) >>> 0,
      elapsed: this.elapsed,
      quota: this.quota,
      stash: this.stash,
      deposited: this.deposited,
      money: this.money,
      powered: this.powered,
      exitOpen: this.exitOpen,
      players,
      monster: this.monster.view(),
      bike: { ...this.monster.bike, isLooted: this.theft.isLooted },
      loss: this.loss,
      ending: this.ending,
      objective: this.phase === 'playing' ? this.objectives.view(viewer) : null,
      objectives: { ...this.objectives.tally },
      oddities: this.odditiesNear(viewer),
      mourners: this.mourners?.view() ?? [],
      lookalike: this.phase === 'playing' ? this.lookalike.view() : null,
      pond: this.phase === 'playing' ? (this.pond?.view() ?? null) : null,
      penguins: this.phase === 'playing' ? (this.penguins?.view() ?? null) : null,
      lift: this.lift.view(),
      surgeon: this.surgeon.view(),
      invigilator: this.invigilator.view(),
      guardRobot: this.guardRobot.view(),
      drone: this.drone.view(),
      possession: this.phase === 'playing' ? this.possession.view() : null,
      traps: this.traps.view(),
      finale: this.finale?.view() ?? null,
      microwave: this.microwave.view(),
      printer: this.printer.view(),
      laptops: this.laptops.view(),
      universe: this.universe.view(viewer),
      depths: this.phase === 'playing' ? this.depths.view(viewer) : null,
    }
  }

  worldState(): WorldState {
    return { revision: this.revision, doors: [...this.world.doorOpen], locked: [...this.world.doorLocked], shutters: [...this.world.shutters], items: this.items, notes: [...this.notes] }
  }

  get worldRevision() {
    return this.revision
  }
}

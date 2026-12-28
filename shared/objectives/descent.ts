import { type Point, distance } from '../common/math.ts'
import { type Rng, createRng, pick, shuffled } from '../common/rng.ts'
import { isBottleNight } from '../game/nights.ts'
import { isExpectedBack } from '../game/presence.ts'
import { findRefuge } from '../game/refuge.ts'
import { ACTION_REACH, DESCENT, EYE_STANDING, REACH, WOUND_SECONDS, countCards, listWakes } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type Action, type DescentView, type Hold, type RunView, isUnharmed } from '../game/state.ts'
import { Replica, findCenter, layOut } from '../map/replica.ts'
import { CONSOLE_SEAT, REPLICA_FLOOR, TELETYPE_FRONT, isInReplica } from '../map/terminals.ts'
import { type Body, isBeside } from '../map/world.ts'
import { Process } from '../monster/process.ts'

type CardHold = Extract<Action, { type: 'hold'; kind: 'card' | 'deck' }>
type Order = Extract<Action, { type: 'command' }>
type Step = Extract<Action, { type: 'teletype' | 'console' | 'descend' }>
type Run = { seed: number; level: number; replica: Replica; punches: number[]; live: ReadonlySet<number>; cards: number; needed: number; isFed: boolean; processes: Process[]; age: number; lit: readonly number[]; lampLeft: number; shutLeft: number; shutRest: number }

const APART = 0.55
const ARRIVAL_ROW = 0.35

export const isCardHold = <T extends { kind: string }>(hold: T): hold is T & { kind: CardHold['kind'] } => hold.kind === 'card' || hold.kind === 'deck'
export const isForDescent = (action: Action): action is Step => action.type === 'teletype' || action.type === 'console' || action.type === 'descend'

export class Descent {
  private readonly sim: Simulation
  private readonly rng: Rng
  private run: Run | null = null
  private level = 1
  private rest = 0
  private bottles = 0
  private isAnnounced = false
  private readonly cleared = new Set<number>()
  private readonly lost = new Set<string>()

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
  }

  reset() {
    this.close()
    this.rest = 0
    this.bottles = 0
    this.isAnnounced = this.sim.night < DESCENT.fromNight
    this.cleared.clear()
  }

  forget() {
    this.close()
    this.level = 1
  }

  update(dt: number) {
    this.rest = Math.max(0, this.rest - dt)
    this.announce()
    if (!this.run) return
    if (this.sim.finale) for (const player of this.visitors()) this.bringBack(player)
    const crew = this.crew()
    if (crew.length === 0) return this.pause(this.run)
    this.tend(this.run, dt)
    for (const player of crew) if (player.hold?.kind === 'card') this.run.punches[Number(player.hold.subject)] = player.hold.progress
    if (this.run.age >= DESCENT.calmSeconds) this.resume(this.run, crew, dt)
  }

  act(player: Player, { type }: Step) {
    if (type === 'teletype') this.cross(player)
    else if (type === 'console') this.operate(player)
    else this.descend(player)
  }

  private cross(player: Player) {
    if (this.run && isInReplica(player.body)) {
      if (this.isAt(player, this.run.replica.layout.terminal)) this.bringBack(player)
      if (this.crew().length === 0) this.finish()
      return
    }
    if (!this.isOpen || this.lost.has(player.id) || !this.isBefore(player, TELETYPE_FRONT)) return
    this.run ??= this.start(this.level)
    this.isAnnounced = true
    this.arrive(player, this.run)
    this.sim.emit({ type: 'descent', act: 'entered', player: player.id })
  }

  private operate(player: Player) {
    if (this.operator || !this.isBefore(player, CONSOLE_SEAT.stand)) return
    this.sim.sit(player, CONSOLE_SEAT)
  }

  command(player: Player, { room, order }: Order) {
    const { run } = this
    const rooms = run?.replica.layout.rooms.flatMap(({ id, number }) => (id > 0 && number === room ? [id] : [])) ?? []
    if (!run || player !== this.operator || rooms.length === 0) return
    if (order === 'lamp') {
      run.lit = rooms
      run.lampLeft = DESCENT.lampSeconds
    } else if (run.shutRest <= 0) {
      run.replica.shutOnly(rooms)
      run.shutLeft = DESCENT.shutSeconds
      run.shutRest = DESCENT.shutSeconds + DESCENT.shutRestSeconds
    } else return
    this.sim.emit({ type: 'descent', act: order, player: player.id })
  }

  private descend(player: Player) {
    const { run } = this
    if (!run?.isFed || !isInReplica(player.body) || !this.isAt(player, run.replica.layout.stairs)) return
    this.reward(run.level)
    this.level = run.level + 1
    const next = this.start(this.level)
    this.run = next
    for (const visitor of this.visitors()) this.arrive(visitor, next)
    this.sim.emit({ type: 'descent', act: 'descended', player: player.id })
  }

  begin(player: Player, action: CardHold) {
    const { run } = this
    if (!run || !isInReplica(player.body)) return
    const { punches, reader } = run.replica.layout
    if (action.kind === 'deck') {
      if (run.cards >= run.needed && !run.isFed && this.isAt(player, reader)) player.hold = { kind: 'deck', progress: 0, subject: null }
      return
    }
    const isTaken = this.crew().some(({ hold }) => hold?.kind === 'card' && hold.subject === String(action.punch))
    const progress = run.punches[action.punch]
    if (progress === undefined || progress >= 1 || isTaken || !this.isAt(player, punches[action.punch])) return
    player.hold = { kind: 'card', progress, subject: String(action.punch) }
  }

  complete(player: Player, { kind, subject }: Hold) {
    const { run } = this
    if (!run || run.isFed || !isInReplica(player.body)) return
    if (kind === 'deck') {
      run.isFed = true
      this.sim.emit({ type: 'descent', act: 'fed', player: player.id })
      return
    }
    const punch = Number(subject)
    const isLive = run.live.has(punch)
    run.punches[punch] = 1
    if (isLive) run.cards++
    this.sim.emit({ type: 'descent', act: isLive ? 'card' : 'blank', player: player.id })
  }

  findReturn(body: Body): Body {
    return isInReplica(body) ? this.exit : body
  }

  view(viewer?: string): DescentView {
    const { run, operator, isOpen, level } = this
    const player = viewer === undefined ? undefined : this.sim.players.get(viewer)
    const isOperator = player !== undefined && player === operator
    const isWatching = run && (isOperator || viewer === undefined || (player && (isInReplica(player.body) || !isUnharmed(player))))
    return { isOpen, level: run?.level ?? level, operator: operator?.id ?? null, run: isWatching ? this.describe(run, isOperator) : null }
  }

  private describe(run: Run, isOperator: boolean): RunView {
    const { seed, level, punches, cards, needed, isFed, processes, replica, lit, live, shutRest } = run
    return {
      seed,
      level,
      punches: [...punches],
      cards,
      needed,
      isFed,
      processes: processes.map((process) => process.view()),
      shut: [...replica.shut],
      lit: [...lit],
      plan: isOperator ? { live: [...live], bound: processes.map(({ bound }) => [...bound]), untilWake: processes.map(({ untilWake }) => untilWake), shutRest } : null,
    }
  }

  private announce() {
    if (this.isAnnounced || !this.isOpen || this.sim.elapsed < DESCENT.announceSeconds) return
    this.isAnnounced = true
    this.sim.emit({ type: 'descent', act: 'found', player: null })
  }

  private get isOpen() {
    return this.rest <= 0 && this.sim.finale === null && isBottleNight(this.sim.night)
  }

  private get operator() {
    return [...this.sim.players.values()].find(({ seat }) => seat?.stand === CONSOLE_SEAT.stand) ?? null
  }

  private get exit() {
    return findRefuge(this.sim, TELETYPE_FRONT)
  }

  private isBefore({ body }: Player, front: Body) {
    return isBeside(body, front, REACH) && this.sim.world.clear(front.floor, body, front, EYE_STANDING)
  }

  private isAt({ body }: Player, fixture: Point & { room: number }) {
    return distance(body, fixture) <= ACTION_REACH && this.run?.replica.roomAt(body).id === fixture.room
  }

  private visitors() {
    return [...this.sim.players.values()].filter(({ body }) => isInReplica(body))
  }

  private crew() {
    return this.visitors().filter(({ status }) => status === 'active')
  }

  private start(level: number): Run {
    const seed = Math.floor(this.rng() * 0xffffffff)
    const needed = countCards(level, this.sim.unharmed().length)
    const punchCount = needed + DESCENT.decoys
    const replica = new Replica(layOut(seed, level, punchCount))
    this.sim.world.replica = replica
    return { seed, level, replica, punches: Array.from({ length: punchCount }, () => 0), live: new Set(shuffled(this.rng, [...Array(punchCount).keys()]).slice(0, needed)), cards: 0, needed, isFed: false, processes: [], age: 0, lit: [], lampLeft: 0, shutLeft: 0, shutRest: 0 }
  }

  private arrive(player: Player, { replica: { layout: { arrival } } }: Run) {
    const angle = player.color * 0.9
    player.body = { floor: REPLICA_FLOOR, x: arrival.x + Math.sin(angle) * ARRIVAL_ROW, z: arrival.z + Math.cos(angle) * ARRIVAL_ROW }
    player.hold = null
  }

  private tend(run: Run, dt: number) {
    run.age += dt
    run.lampLeft -= dt
    run.shutLeft -= dt
    run.shutRest = Math.max(0, run.shutRest - dt)
    if (run.lampLeft <= 0) run.lit = []
    if (run.shutLeft <= 0) run.replica.shutOnly([])
  }

  private resume(run: Run, crew: readonly Player[], dt: number) {
    if (run.processes.length === 0) this.spawn(run, crew)
    const pace = Math.min(DESCENT.pace.most, DESCENT.pace.first + (run.level - 1) * DESCENT.pace.growth)
    for (const process of run.processes) {
      const caught = process.update(dt, crew, run.replica, pace)
      if (!caught) continue
      this.expel(caught)
      process.withdraw(this.pickFarSpot(run, crew.filter((player) => player !== caught)))
      return
    }
  }

  private spawn(run: Run, crew: readonly Player[]) {
    const wakes = listWakes(run.level, crew.length)
    const groups = wakes.filter((wake) => wake === 'still').length
    run.processes = wakes.map((wake, id) => new Process(id, wake, crew.filter((_, index) => wake !== 'still' || index % groups === id % Math.min(groups, crew.length)).map((player) => player.id), this.pickFarSpot(run, crew)))
  }

  private pickFarSpot({ replica }: Run, crew: readonly Player[]) {
    const { layout } = replica
    const fields = (crew.length > 0 ? crew.map(({ body }) => body) : [layout.arrival]).map((body) => replica.countSteps(body))
    const nearest = layout.cells.map((_, cell) => Math.min(...fields.map((steps) => steps[cell])))
    const farthest = Math.max(...nearest.filter((steps) => steps < Infinity))
    return findCenter(layout, pick(this.rng, nearest.flatMap((steps, cell) => (steps < Infinity && steps >= farthest * APART ? [cell] : []))))
  }

  private reward(level: number) {
    if (this.cleared.has(level)) return
    this.cleared.add(level)
    for (const player of this.crew()) player.battery = 1
    if (this.bottles >= DESCENT.bottles || this.sim.deposited >= this.sim.quota) return
    this.bottles++
    this.sim.credit(1)
  }

  private expel(player: Player) {
    this.lost.add(player.id)
    this.move(player)
    player.wounded = WOUND_SECONDS
    player.battery = Math.max(0, player.battery - DESCENT.charge)
    this.sim.noise(player.body, DESCENT.noise)
    this.sim.emit({ type: 'descent', act: 'caught', player: player.id })
    if (this.crew().length > 0 || !this.run) return
    this.level = Math.max(1, this.run.level - 1)
    this.finish()
  }

  private bringBack(player: Player) {
    if (this.run) this.level = this.run.level
    this.move(player)
    this.sim.emit({ type: 'descent', act: 'returned', player: player.id })
  }

  private move(player: Player) {
    player.body = { ...this.exit }
    player.hold = null
  }

  private pause(run: Run) {
    if (this.visitors().some(isExpectedBack)) run.age = 0
    else this.finish()
  }

  private finish() {
    this.close()
    this.rest = DESCENT.restSeconds
  }

  private close() {
    for (const player of this.visitors()) this.move(player)
    this.run = null
    this.sim.world.replica = null
    this.lost.clear()
  }
}

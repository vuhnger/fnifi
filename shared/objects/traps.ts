import { START, EXIT, MACHINES } from '../map/building.ts'
import { isInLift } from './lift.ts'
import { cellCenter, isWalkable, nearestCell } from '../map/grid.ts'
import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import { DRUG_SECONDS, EYE_STANDING, REACH, TRAP, WOUND_SECONDS } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { isInBliss } from '../map/bliss.ts'
import { type TrapKind, type TrapView, trapKinds } from '../game/state.ts'
import { WATCH_RANGE } from '../monster/walker.ts'
import { type Body, gap } from '../map/world.ts'

type Trap = TrapView & { since: number }
type Footfall = { body: Body; yaw: number; visits: number }

const CELL = 2.5
const RECORD_SECONDS = 0.5
const SPARED = [START, EXIT, ...MACHINES]

export class Traps {
  private list: Trap[] = []
  private routes = new Map<string, Footfall>()
  private sinceRecorded = 0
  private nextId = 1
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.list = []
    this.routes.clear()
  }

  get armed() {
    return this.list.filter((trap) => trap.state === 'armed').length
  }

  lay({ floor, x, z }: Body, yaw: number, kind: TrapKind = pick(this.rng, trapKinds), state: TrapView['state'] = 'armed') {
    if (this.list.length >= TRAP.limit) this.list.splice(Math.max(0, this.list.findIndex((trap) => trap.state === 'spent')), 1)
    const trap: Trap = { id: this.nextId++, kind, floor, x, z, yaw, state, held: null, since: 0 }
    this.list.push(trap)
    if (state === 'armed') this.announce(trap, 'laid')
  }

  leaveRemains(count: number, spots: readonly Body[]) {
    for (const spot of shuffled(this.rng, spots).slice(0, Math.max(0, count))) this.lay(cellCenter(nearestCell(spot.floor, spot.x, spot.z)), between(this.rng, -Math.PI, Math.PI), 'snare', 'spent')
  }

  private announce(trap: Trap, act: 'laid' | 'sprung' | 'freed' | 'disarmed', player: string | null = null) {
    const { kind, floor, x, z } = trap
    this.sim.emit({ type: 'trap', kind, act, player, floor, x, z })
  }

  update(dt: number) {
    this.recordRoutes(dt)
    for (const trap of this.list) {
      trap.since += dt
      if (trap.state === 'armed') this.trigger(trap)
      else if (trap.state === 'sprung') this.linger(trap)
    }
  }

  private recordRoutes(dt: number) {
    this.sinceRecorded += dt
    if (this.sinceRecorded < RECORD_SECONDS) return
    this.sinceRecorded = 0
    for (const { status, body, yaw, speed } of this.sim.players.values()) {
      if (status !== 'active' || speed < 1) continue
      const key = `${body.floor}:${Math.round(body.x / CELL)}:${Math.round(body.z / CELL)}`
      this.routes.set(key, { body: { ...body }, yaw, visits: (this.routes.get(key)?.visits ?? 0) + 1 })
    }
  }

  busiestSpot(): Footfall | null {
    const players = this.sim.standing()
    const isHidden = ({ body }: Footfall) =>
      players.every((player) => gap(player.body, body) > TRAP.distance && (gap(player.body, body) > WATCH_RANGE || !this.sim.world.clear(body.floor, player.body, body, EYE_STANDING)))
    const isFree = ({ body }: Footfall) => isWalkable(body) && !isInLift(body) && !isInBliss(body) && SPARED.every((spot) => gap(spot, body) > TRAP.sparedRadius) && this.list.every((trap) => gap(trap, body) > TRAP.spacing)
    const usable = [...this.routes.values()].filter((spot) => isFree(spot) && isHidden(spot)).sort((a, b) => b.visits - a.visits)
    return usable.length > 0 ? pick(this.rng, usable.slice(0, 5)) : null
  }

  private touches(trap: Trap, player: Player) {
    if (player.status !== 'active' || player.taken || player.seat || gap(trap, player.body) > TRAP.wireHalfWidth || !this.sim.world.canTouch(trap, player.body)) return false
    if (trap.kind !== 'wire') return gap(trap, player.body) < TRAP.radius
    if (player.height > TRAP.wireHeight) return false
    const dx = player.body.x - trap.x
    const dz = player.body.z - trap.z
    return Math.abs(dx * Math.sin(trap.yaw) + dz * Math.cos(trap.yaw)) < TRAP.wireDepth
  }

  private trigger(trap: Trap) {
    const victim = [...this.sim.players.values()].find((player) => this.touches(trap, player))
    if (!victim) return
    trap.state = 'sprung'
    trap.since = 0
    victim.hold = null
    if (trap.kind === 'snare') {
      trap.held = victim.id
      victim.held = true
    } else if (trap.kind === 'wire') victim.wounded = WOUND_SECONDS
    this.announce(trap, 'sprung', victim.id)
    this.sim.noise(trap, TRAP.noise)
  }

  private linger(trap: Trap) {
    if (trap.kind === 'snare') {
      const captive = this.sim.players.get(trap.held ?? '')
      if (captive?.status !== 'active') this.release(trap)
      return
    }
    if (trap.kind === 'gas') for (const player of this.sim.players.values()) if (player.status === 'active' && player.taken !== 'possessed' && gap(player.body, trap) < TRAP.gasRadius && this.sim.world.canTouch(trap, player.body)) player.drugged = DRUG_SECONDS
    if (trap.since > (trap.kind === 'gas' ? TRAP.gasSeconds : TRAP.wireSeconds)) trap.state = 'spent'
  }

  private release(trap: Trap) {
    const captive = this.sim.players.get(trap.held ?? '')
    if (captive) captive.held = false
    trap.held = null
    trap.state = 'spent'
  }

  private workable(player: Player, id: number) {
    const trap = this.list.find((entry) => entry.id === id)
    if (!trap || gap(player.body, trap) > REACH) return null
    return trap.state === 'armed' || trap.held !== null ? trap : null
  }

  begin(player: Player, id: number) {
    if (this.workable(player, id) && (!player.held || this.findHoldingTrap(player)?.id === id)) player.hold = { kind: 'trap', progress: 0, subject: `${id}` }
  }

  private findHoldingTrap(player: Player) {
    return this.list.find((trap) => trap.held === player.id)
  }

  getSeconds(player: Player, id: number) {
    const trap = this.list.find((entry) => entry.id === id)
    if (!trap?.held) return TRAP.disarmSeconds
    return trap.held === player.id ? TRAP.struggleSeconds : TRAP.freeSeconds
  }

  finish(player: Player, id: number) {
    const trap = this.workable(player, id)
    if (!trap) return
    this.announce(trap, trap.held ? 'freed' : 'disarmed', trap.held ?? player.id)
    this.release(trap)
  }

  view(): TrapView[] {
    return this.list.map(({ id, kind, floor, x, z, yaw, state, held }) => ({ id, kind, floor, x, z, yaw, state, held }))
  }
}

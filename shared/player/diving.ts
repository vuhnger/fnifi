import { closest } from '../common/math.ts'
import { createRng, pick, type Rng } from '../common/rng.ts'
import { ACTION_REACH, AIR, MOVE_BURST, SWIM, VALVE, bottleKinds, isBottle, crewValue } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { Action, Correction, DiveView, GripView, Input, ValveView } from '../game/state.ts'
import { ENTRY, POCKET, POND_EDGE, POND_FLOOR, type WaterPoint, SURFACE, bottleSpots, isClearWater, isInPond, pockets, span, swim, valveSpots } from '../map/pond.ts'
import { gap } from '../map/world.ts'
import { Lurker } from '../monster/lurker.ts'
import { takeAnyBottle } from './deliveries.ts'
import { measureAngle, swimEffort, swimmerSpot } from './swimming.ts'

const ENTRY_GAP = 0.8
const NEAR_SURFACE = 1.4
const TOLERANCE = 0.35
const SURFACE_HEAD = 0.3

export function findPocket({ x, y, z }: WaterPoint) {
  return pockets.findIndex((pocket) => Math.abs(x - pocket.x) < POCKET.half && Math.abs(z - pocket.z) < POCKET.half && y > pocket.y - POCKET.depth && y < pocket.y)
}

export class Diving {
  pull = 0
  maw: number | null = null
  valves: ValveView[] = []
  grips: GripView[] = []
  readonly lurker: Lurker
  private pockets = pockets.map(() => 1)
  private bottleIn = 0
  private rng: Rng = createRng(1)
  private readonly sim: Simulation

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.lurker = new Lurker(sim, seed)
    this.rng = createRng(~seed)
  }

  reset() {
    this.pull = 0
    this.maw = null
    this.valves = []
    this.grips = []
    this.pockets = pockets.map(() => 1)
    this.bottleIn = 0
    this.lurker.reset()
  }

  get isOpen() {
    return this.sim.finale?.foe === 'pond'
  }

  divers() {
    return [...this.sim.players.values()].filter((player) => player.status === 'active' && isInPond(player.body))
  }

  isLighting(player: Player, target: WaterPoint, { range, angle }: { range: number; angle: number }) {
    const from = swimmerSpot(player)
    return player.status === 'active' && this.sim.isLit(player) && span(from, target) < range && measureAngle(from, player, target) < angle && isClearWater(from, target)
  }

  isBreathing(player: Player) {
    return player.height > SURFACE - SURFACE_HEAD || findPocket(swimmerSpot(player)) >= 0
  }

  isBeside(player: Player, other: Player) {
    return isInPond(other.body) && span(swimmerSpot(player), swimmerSpot(other)) < ACTION_REACH
  }

  spoil(pocket: number) {
    this.pockets[pocket] = 0
  }

  isFull(pocket: number) {
    return this.pockets[pocket] > 0.5
  }

  enter(player: Player) {
    if (!this.isOpen || gap(player.body, POND_EDGE) > ACTION_REACH) return
    player.hold = null
    this.place(player, { ...ENTRY, x: ENTRY.x + ((player.color % 4) - 1.5) * ENTRY_GAP })
    player.allowance = SWIM.burst
    this.sim.emit({ type: 'dive', act: 'in', player: player.id })
  }

  act(player: Player, action: Action) {
    if (player.held && action.type !== 'breathe') return
    if (action.type === 'dive') this.climbOut(player)
    else if (action.type === 'breathe') this.breathe(player)
    else if (action.type === 'hold') this.begin(player, action)
    else if (action.type === 'item') this.pickUp(player, action.id)
  }

  private begin(player: Player, action: Extract<Action, { type: 'hold' }>) {
    if (action.kind !== 'air' && action.kind !== 'valve') return this.sim.beginHold(player, action)
    const subject = action.kind === 'air' ? action.player : String(action.valve)
    if (this.canHold(player, action.kind, subject)) player.hold = { kind: action.kind, progress: 0, subject }
  }

  valvePace(id: number) {
    const turning = this.handsOn(id).length
    return turning === 0 ? 0 : (1 + (turning - 1) * VALVE.helper) / crewValue(VALVE.seconds, this.sim.players.size)
  }

  share(player: Player, to: string) {
    const other = this.sim.players.get(to)
    if (!other || !this.canHold(player, 'air', to)) return
    if (player.bag.some(isBottle)) {
      takeAnyBottle(player)
      other.air = Math.min(1, other.air + AIR.bottle)
    } else player.air = other.air = (player.air + other.air) / 2
    this.sim.emit({ type: 'air', player: player.id, to })
  }

  revive(player: Player) {
    player.gasp = 0
    player.air = Math.max(player.air, AIR.revived)
    if (!isInPond(player.body) || !player.recovering) return
    const { x, y, z } = closest(pockets, (pocket) => span(pocket, swimmerSpot(player)))!
    this.place(player, { x, y: y - SWIM.radius, z })
  }

  move(player: Player, input: Input): Correction | null {
    const from = swimmerSpot(player)
    const asked = { x: input.x, y: input.height, z: input.z }
    const correct = () => ({ body: { ...player.body, height: player.height }, asked: { floor: input.floor, x: input.x, z: input.z, height: input.height } })
    if (player.status === 'active') Object.assign(player, { yaw: input.yaw, pitch: input.pitch, crouched: false, light: input.light })
    const canSwim = this.sim.phase === 'playing' && player.status === 'active' && !player.held
    if (input.floor !== POND_FLOOR) return correct()
    if (!canSwim) return span(from, asked) < TOLERANCE ? null : correct()
    const by = { x: asked.x - from.x, y: asked.y - from.y, z: asked.z - from.z }
    const effort = swimEffort(by, this.pull)
    if (effort > player.allowance) return correct()
    this.place(player, swim(from, by, SWIM.lenientRadius))
    player.allowance -= effort
    player.stride += effort
    if (player.hold && !this.canHold(player, player.hold.kind, player.hold.subject)) player.hold = null
    return span(swimmerSpot(player), asked) < TOLERANCE ? null : correct()
  }

  place(player: Player, { x, y, z }: WaterPoint) {
    player.body = { floor: POND_FLOOR, x, z }
    player.height = y
  }

  update(dt: number) {
    for (const player of this.sim.players.values()) if (!isInPond(player.body)) player.air = Math.min(1, player.air + dt / AIR.fillSeconds)
    if (!this.isOpen) return
    this.pockets = this.pockets.map((left) => Math.min(1, left + dt / AIR.refillSeconds))
    for (const player of this.divers()) this.ventilate(player, dt)
    this.turnValves(dt)
    this.restock(dt)
    this.lurker.update(dt)
  }

  view(): DiveView | null {
    if (!this.isOpen) return null
    return { pull: this.pull, maw: this.maw, pockets: [...this.pockets], valves: this.valves.map((valve) => ({ ...valve })), grips: this.grips.map((grip) => ({ ...grip })), lurker: this.lurker.view() }
  }

  hunter() {
    const { yaw, state, x, z } = this.lurker.view()
    return this.isOpen && state !== 'lurk' ? { floor: POND_FLOOR, x, z, yaw } : null
  }

  private canHold(player: Player, kind: string, subject: string | null) {
    if (kind === 'revive') return this.sim.isReviving(player)
    if (kind === 'valve') {
      const id = Number(subject)
      return this.valves.some((valve) => valve.id === id && valve.progress < 1) && span(swimmerSpot(player), valveSpots[id]) < VALVE.reach
    }
    const other = this.sim.players.get(subject ?? '')
    if (kind !== 'air' || !other || other === player || other.status !== 'active' || !isInPond(other.body)) return false
    return span(swimmerSpot(player), swimmerSpot(other)) < AIR.shareReach && (player.bag.some(isBottle) || player.air > other.air + AIR.shareGap)
  }

  private climbOut(player: Player) {
    if (span(swimmerSpot(player), { ...ENTRY, y: SURFACE }) > ACTION_REACH || player.height < SURFACE - NEAR_SURFACE) return
    player.hold = null
    player.body = { ...POND_EDGE }
    player.height = 0
    player.gasp = 0
    player.allowance = MOVE_BURST
    this.sim.emit({ type: 'dive', act: 'out', player: player.id })
    if (this.sim.exitOpen) this.sim.escape(player)
  }

  private breathe(player: Player) {
    if (player.air > 1 - AIR.shareGap || !takeAnyBottle(player)) return
    player.air = Math.min(1, player.air + AIR.bottle)
    this.sim.emit({ type: 'dive', act: 'breath', player: player.id })
  }

  private pickUp(player: Player, id: number) {
    const item = this.sim.supplies.items.find((entry) => entry.id === id)
    if (item && isInPond(item) && span(swimmerSpot(player), item) < ACTION_REACH) this.sim.receive(player, item)
  }

  private ventilate(player: Player, dt: number) {
    const pocket = findPocket(swimmerSpot(player))
    const isUp = player.height > SURFACE - SURFACE_HEAD
    if (isUp || pocket >= 0) player.battery = Math.min(1, player.battery + dt / AIR.chargeSeconds)
    player.air = Math.max(0, player.air - (dt / AIR.seconds) * (player.held ? AIR.held : player.speed > SWIM.cruise + 0.3 ? AIR.sprint : 1))
    const wanted = Math.min(1 - player.air, dt / AIR.fillSeconds)
    if (isUp) player.air += wanted
    else if (pocket >= 0) player.air += this.draw(pocket, wanted)
    this.gasp(player, dt)
  }

  private draw(pocket: number, wanted: number) {
    const { alone, perPlayer } = AIR.breaths
    const breaths = alone + perPlayer * this.sim.players.size
    const share = Math.min(wanted / breaths, this.pockets[pocket])
    this.pockets[pocket] -= share
    return share * breaths
  }

  private gasp(player: Player, dt: number) {
    if (player.air > 0) {
      player.gasp = 0
      return
    }
    if (player.gasp === 0) this.sim.emit({ type: 'dive', act: 'gasp', player: player.id })
    player.gasp += dt
    if (player.gasp < AIR.gaspSeconds) return
    player.gasp = 0
    this.sim.capture(player, 'drowned')
  }

  private turnValves(dt: number) {
    for (const valve of this.valves) {
      const hands = valve.progress < 1 ? this.handsOn(valve.id) : []
      valve.isTurning = hands.length > 0
      if (!valve.isTurning) continue
      valve.progress = Math.min(1, valve.progress + this.valvePace(valve.id) * dt)
      const isOpen = valve.progress === 1
      for (const player of hands) player.hold = isOpen ? null : { ...player.hold!, progress: valve.progress }
      if (isOpen) this.sim.emit({ type: 'valve', id: valve.id })
    }
  }

  private handsOn(id: number) {
    return this.divers().filter(({ hold }) => hold?.kind === 'valve' && hold.subject === String(id))
  }

  private restock(dt: number) {
    this.bottleIn -= dt
    const lying = this.sim.supplies.items.filter(isInPond)
    const { alone, perPlayer } = AIR.bottles
    if (this.bottleIn > 0 || lying.length >= alone + perPlayer * this.sim.players.size) return
    const free = bottleSpots.filter((spot) => !lying.some((item) => span(item, spot) < 0.1))
    if (free.length === 0) return
    this.bottleIn = AIR.bottleSeconds
    this.sim.supplies.lay(pick(this.rng, bottleKinds), pick(this.rng, free))
  }
}

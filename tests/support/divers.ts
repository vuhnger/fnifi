import { bearing, wrapAngle } from '../../shared/common/math.ts'
import { createRng } from '../../shared/common/rng.ts'
import { AIR, GRIP, SWIM, hasRoom, isBottle } from '../../shared/game/rules.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import { type GameEvent, finaleStages } from '../../shared/game/state.ts'
import { ENTRY, POND_EDGE, type WaterPoint, SURFACE, findRoute, gripSpots, isClearWater, isInPond, routeLength, pockets, span, swim, valveSpots } from '../../shared/map/pond.ts'
import { findPocket } from '../../shared/player/diving.ts'
import { swimmerSpot } from '../../shared/player/swimming.ts'
import { POND_NIGHT } from './nights.ts'

export type PondStage = (typeof finaleStages.pond)[number]
type Look = { yaw: number; pitch: number }

const STEP = 0.1
const REACTION = { quick: 0.8, slow: 5, slowShare: 0.3 }
const NOTICE = { range: 9, cone: 1.2, hearing: 3 }
const TURN = 3.2
const AIM_ERROR = 0.12
const MARGIN = 0.16
const SHINE_FROM = 6.5

const lookAt = (from: WaterPoint, to: WaterPoint): Look => ({ yaw: bearing(from, to), pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) })

export function createCrew(size: number, seed = 1, isDiving = true) {
  const sim = new Simulation(seed)
  const players = Array.from({ length: size }, (_, index) => sim.addPlayer(`p${index}`, `P${index}`)!)
  sim.startNight(POND_NIGHT)
  sim.drain()
  if (isDiving) for (const player of players) dive(sim, player)
  return { sim, players, player: players[0] }
}

export function dive(sim: Simulation, player: Player) {
  player.body = { ...POND_EDGE }
  sim.act(player.id, { type: 'dive' })
}

export const currentStage = (sim: Simulation): PondStage => finaleStages.pond[sim.finale!.view().stage]

export function skipStages(sim: Simulation, stage: PondStage) {
  while (currentStage(sim) !== stage) sim.finale!.next()
}

export function put(sim: Simulation, player: Player, at: WaterPoint) {
  sim.diving.place(player, at)
  player.allowance = SWIM.burst
}

export const createInput = (player: Player, at: WaterPoint, look: Look = player, light = true) => ({ floor: player.body.floor, x: at.x, z: at.z, height: at.y, yaw: look.yaw, pitch: look.pitch, crouched: false, light })

export class Divers {
  readonly events: GameEvent[] = []
  readonly idle = new Set<string>()
  private readonly sim: Simulation
  private readonly rng: () => number
  private readonly alarmed = new Map<string, number>()
  private readonly breaks = new Map<string, WaterPoint>()

  constructor(sim: Simulation, seed = 1) {
    this.sim = sim
    this.rng = createRng(seed * 77)
  }

  play(seconds: number, until: () => boolean = () => false) {
    for (let time = 0; time < seconds && this.sim.phase === 'playing' && !until(); time += STEP) {
      for (const player of this.sim.unharmed()) if (!this.idle.has(player.id)) this.act(player)
      this.sim.update(STEP)
      this.events.push(...this.sim.drain())
    }
    return this
  }

  private act(player: Player) {
    if (!isInPond(player.body)) return dive(this.sim, player)
    const at = swimmerSpot(player)
    if (player.air < 0.35 && player.bag.some(isBottle)) this.sim.act(player.id, { type: 'breathe' })
    if ((player.held || player.air > 0.2) && this.faceLurker(player, at)) return
    if (player.held) return
    for (const item of this.sim.supplies.items) if (isInPond(item) && span(item, at) < 2.5 && hasRoom(player.bag, item.kind)) this.sim.act(player.id, { type: 'item', id: item.id })
    if (this.seekAir(player, at) || this.rescue(player, at)) return
    this[currentStage(this.sim)](player, at)
  }

  private faceLurker(player: Player, at: WaterPoint) {
    const { lurker } = this.sim.diving
    const away = span(at, lurker.at)
    const look = lookAt(at, lurker.at)
    const isAhead = Math.abs(wrapAngle(look.yaw - player.yaw)) < NOTICE.cone
    const isNoticed = player.held || (lurker.state !== 'lurk' && lurker.state !== 'flee' && isClearWater(at, lurker.at) && (away < NOTICE.hearing || (isAhead && away < NOTICE.range)))
    if (!isNoticed) {
      this.alarmed.delete(player.id)
      return false
    }
    const since = this.alarmed.get(player.id) ?? this.sim.time + (this.rng() < REACTION.slowShare ? REACTION.slow : REACTION.quick)
    this.alarmed.set(player.id, since)
    if (this.sim.time < since) return false
    this.turn(player, at, look)
    return true
  }

  private turn(player: Player, at: WaterPoint, look: Look, light = true) {
    const yaw = player.yaw + Math.max(-TURN * STEP, Math.min(TURN * STEP, wrapAngle(look.yaw - player.yaw)))
    const pitch = player.pitch + Math.max(-TURN * STEP, Math.min(TURN * STEP, look.pitch - player.pitch))
    const shake = () => (this.rng() - 0.5) * 2 * AIM_ERROR
    this.sim.applyInput(player.id, createInput(player, at, { yaw: yaw + shake(), pitch: pitch + shake() }, light))
  }

  private swimStroke(player: Player, at: WaterPoint, goal: WaterPoint, isHurried = false) {
    const [next] = findRoute(at, goal)
    const { pull } = this.sim.diving
    const pace = (isHurried ? SWIM.sprint : SWIM.cruise) * 0.92
    const away = span(at, next) || 1
    const reach = Math.min(away, (pace - (next.y > at.y ? (pull * (next.y - at.y)) / away : 0)) * STEP) / away
    const reached = swim(at, { x: (next.x - at.x) * reach, y: (next.y - at.y) * reach, z: (next.z - at.z) * reach }, SWIM.radius)
    this.turn(player, reached, lookAt(at, next))
  }

  private seekAir(player: Player, at: WaterPoint) {
    const haven = this.breaks.get(player.id)
    if (haven) {
      const isDry = span(at, haven) < 0.5 && !this.isFresh(haven)
      if (player.air > 0.92 || (isDry && player.air > 0.4) || currentStage(this.sim) === 'surface') this.breaks.delete(player.id)
      else this.swimStroke(player, at, haven, player.air < 0.12)
      return this.breaks.has(player.id)
    }
    const places = [...pockets.filter((_, index) => this.sim.diving.isFull(index)).map((pocket) => ({ ...pocket, y: pocket.y - SWIM.radius })), { x: ENTRY.x, y: SURFACE, z: ENTRY.z }]
    const [nearest] = places.map((place) => ({ place, away: routeLength(at, findRoute(at, place)) })).sort((a, b) => a.away - b.away)
    if (player.air > nearest.away / SWIM.cruise / AIR.seconds + MARGIN || currentStage(this.sim) === 'surface') return false
    this.breaks.set(player.id, nearest.place)
    return true
  }

  private isFresh(haven: WaterPoint) {
    const pocket = findPocket(haven)
    return pocket < 0 || this.sim.diving.isFull(pocket)
  }

  private rescue(player: Player, at: WaterPoint) {
    const others = [...this.sim.players.values()].filter((other) => other !== player && isInPond(other.body))
    const downed = others.find((other) => other.status === 'downed' && !other.recovering)
    const nearest = downed && this.able().sort((a, b) => span(swimmerSpot(a), swimmerSpot(downed)) - span(swimmerSpot(b), swimmerSpot(downed)))[0]
    if (downed && nearest === player) {
      if (span(at, swimmerSpot(downed)) < 2) this.hold(player, { type: 'hold', kind: 'revive', player: downed.id })
      else this.swimStroke(player, at, swimmerSpot(downed), true)
      return true
    }
    const breathless = others.find((other) => other.status === 'active' && other.air < 0.25 && player.air > 0.55 && span(at, swimmerSpot(other)) < 1.8)
    if (breathless) this.hold(player, { type: 'hold', kind: 'air', player: breathless.id })
    return breathless !== undefined
  }

  private able() {
    return this.sim.diving.divers().filter(({ id, held }) => !held && !this.idle.has(id))
  }

  private hold(player: Player, action: Parameters<Simulation['act']>[1] & { kind: string }) {
    if (player.hold?.kind !== action.kind) this.sim.act(player.id, action)
  }

  private dive(player: Player, at: WaterPoint) {
    this.swimStroke(player, at, { x: ENTRY.x, y: SURFACE, z: ENTRY.z })
  }

  private valves(player: Player, at: WaterPoint) {
    const left = this.sim.diving.valves.filter(({ progress }) => progress < 1).map(({ id }) => id)
    const taken = new Map(this.able().filter((other) => other !== player && other.hold?.kind === 'valve').map((other) => [Number(other.hold!.subject), other]))
    const own = player.hold?.kind === 'valve' ? Number(player.hold.subject) : null
    const valveCost = (id: number) => routeLength(at, findRoute(at, valveSpots[id])) + (taken.has(id) ? 18 : 0)
    const id = own ?? left.sort((a, b) => valveCost(a) - valveCost(b))[0]
    if (id === undefined) return
    if (span(at, valveSpots[id]) < 1.5) this.hold(player, { type: 'hold', kind: 'valve', valve: id })
    else this.swimStroke(player, at, valveSpots[id])
  }

  private grips(player: Player, at: WaterPoint) {
    const left = this.sim.diving.grips.filter(({ isLoose }) => !isLoose).map(({ id }) => id).sort((a, b) => span(at, gripSpots[a]) - span(at, gripSpots[b]))
    const index = this.able().indexOf(player)
    const grip = gripSpots[left[this.sim.players.size === 1 ? 0 : index % left.length]]
    if (span(at, grip) < Math.min(SHINE_FROM, GRIP.range) && isClearWater(at, grip)) this.turn(player, at, lookAt(at, grip))
    else this.swimStroke(player, at, { x: grip.x + Math.sin(grip.yaw) * 4, y: grip.y, z: grip.z + Math.cos(grip.yaw) * 4 })
  }

  private surface(player: Player, at: WaterPoint) {
    if (at.y > SURFACE - 1.2 && span(at, { ...ENTRY, y: SURFACE }) < 2.5) this.sim.act(player.id, { type: 'dive' })
    else this.swimStroke(player, at, { x: ENTRY.x, y: SURFACE, z: ENTRY.z }, true)
  }
}

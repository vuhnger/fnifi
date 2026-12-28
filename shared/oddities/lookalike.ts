import { EXIT, type Floor, MACHINES, isSolid, isUndergroundRoom, passages, rooms, stairs } from '../map/building.ts'
import { bearing, distance } from '../common/math.ts'
import { isWalkable } from '../map/grid.ts'
import { isOpenOn } from '../map/nav.ts'
import type { OddityPlayer } from './oddity.ts'
import { LOOK_EVERY, isFacing } from './oddityBehaviours.ts'
import { type Rng, between, createRng, pick, shuffled } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { BEAM, LOOKALIKE } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import type { Shout } from '../player/shouts.ts'
import type { Body } from '../map/world.ts'

export type LookalikeView = { floor: Floor; x: number; z: number; yaw: number; player: string; watching: string | null }
type Figure = LookalikeView & { call: Shout; callsLeft: number; untilCall: number; isSeen: boolean; unseen: number; stared: number; turned: number }

const WALL_GAP = 0.6
const PASSAGE_GAP = 2
const VIEW_CONE = 1
const LEAN = 0.5
const calmStates: readonly string[] = ['absent', 'patrol', 'idle']

const isNear = (a: Body, b: Body, reach: number) => a.floor === b.floor && distance(a, b) < reach

const landings = stairs.flatMap(({ floor, rect }) => [floor, floor + 1].map((level) => ({ floor: level, rect })))
const isByStairs = ({ floor, x, z }: Body) =>
  landings.some(({ floor: level, rect }) => level === floor && x > rect.x0 - PASSAGE_GAP && x < rect.x1 + PASSAGE_GAP && z > rect.z0 - PASSAGE_GAP && z < rect.z1 + PASSAGE_GAP)
const isOutOfTheWay = (spot: Body) => isWalkable(spot) && !isByStairs(spot) && ![...passages, ...MACHINES, EXIT].some((passage) => isNear(passage, spot, PASSAGE_GAP))

export const corners: readonly Body[] = rooms
  .filter((room) => !isSolid(room) && !isUndergroundRoom(room) && room.kind !== 'lift' && room.kind !== 'outdoor')
  .flatMap(({ floor, rects }) =>
    rects.flatMap(({ x0, x1, z0, z1 }) => [x0 + WALL_GAP, x1 - WALL_GAP].flatMap((x) => [z0 + WALL_GAP, z1 - WALL_GAP].map((z) => ({ floor, x, z })))),
  )
  .filter(isOutOfTheWay)

export class Lookalike {
  private readonly rng: Rng
  private readonly sim: Simulation
  private figure: Figure | null = null
  private rested = 0
  private patience = 0
  private untilRetry = 0
  private untilLook = 0
  private appeared = 0

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
    this.reset()
  }

  reset() {
    this.figure = null
    this.appeared = 0
    this.rest()
  }

  view(): LookalikeView | null {
    if (!this.figure) return null
    const { floor, x, z, yaw, player, watching } = this.figure
    return { floor, x, z, yaw, player, watching }
  }

  update(dt: number, players: readonly OddityPlayer[]) {
    if (this.figure) {
      this.speak(dt, this.figure)
      this.observe(dt, this.figure, players)
    } else if (this.isCalm()) this.wait(dt, players)
  }

  expose(caller: string) {
    if (this.figure?.player === caller) this.vanish(true)
  }

  private rest() {
    this.rested = 0
    this.untilRetry = 0
    this.patience = this.rng()
  }

  private isCalm() {
    const { finale, hasTruce, monster, players } = this.sim
    return !finale && !hasTruce && calmStates.includes(monster.state) && ![...players.values()].some(({ status }) => status === 'downed')
  }

  private wait(dt: number, players: readonly OddityPlayer[]) {
    const recorded = players.filter(({ id }) => this.sim.voices.has(id))
    const { perNight, restSeconds } = LOOKALIKE[recorded.length > 0 ? 'recorded' : 'silent']
    this.rested += dt
    this.untilRetry -= dt
    const isDue = this.rested > restSeconds.least + this.patience * (restSeconds.most - restSeconds.least)
    if (!isDue || this.untilRetry > 0 || this.appeared >= perNight) return
    this.untilRetry = LOOKALIKE.retrySeconds
    const isSilentToo = hasDanger(this.sim.night, 'lookalike') && (this.appeared > 0 || recorded.length === 0)
    this.appear(players, isSilentToo ? players : recorded)
  }

  private appear(players: readonly OddityPlayer[], voices: readonly OddityPlayer[]) {
    for (const witness of shuffled(this.rng, players)) {
      const absent = voices.filter((player) => player !== witness && this.isElsewhere(player, witness))
      const spots = absent.length > 0 ? corners.filter((corner) => this.isFree(corner, witness, players)) : []
      if (spots.length === 0) continue
      const spot = pick(this.rng, spots)
      const copied = absent.filter((player) => this.isAbsent(player, spot, players)).map(({ id }) => id)
      if (copied.length === 0) continue
      const yaw = bearing(witness, spot) + between(this.rng, -LEAN, LEAN)
      this.figure = { ...spot, yaw, ...this.sim.voices.borrow(this.rng, copied), watching: null, callsLeft: LOOKALIKE.calls, untilCall: 0, isSeen: false, unseen: 0, stared: 0, turned: 0 }
      this.appeared++
      return
    }
  }

  private speak(dt: number, figure: Figure) {
    figure.untilCall -= dt
    const isAnswered = figure.isSeen && figure.callsLeft < LOOKALIKE.calls
    if (figure.untilCall > 0 || figure.callsLeft === 0 || isAnswered) return
    figure.callsLeft--
    figure.untilCall = LOOKALIKE.callSeconds
    const { player, call, floor, x, z } = figure
    this.sim.emit({ type: 'mimic', player, call, floor, x, z })
  }

  private isFree(spot: Body, witness: OddityPlayer, players: readonly OddityPlayer[]) {
    const { nearest, farthest } = LOOKALIKE.range
    if (!isNear(spot, witness, farthest) || !isOpenOn(this.sim.night, spot) || !this.sim.world.clear(spot.floor, witness, spot, 1.5)) return false
    return !players.some((player) => isNear(spot, player, nearest) || this.isInView(player, spot))
  }

  private isInView(player: OddityPlayer, spot: Body) {
    return isFacing(this.sim.world, player, spot, Infinity, VIEW_CONE)
  }

  private isElsewhere(player: Body, place: Body) {
    return player.floor !== place.floor || (distance(player, place) >= LOOKALIKE.teammateDistance && !this.sim.world.clear(place.floor, player, place, 1.5))
  }

  private isAbsent(teammate: Body, spot: Body, players: readonly OddityPlayer[]) {
    const witnesses = players.filter((player) => player !== teammate && !this.isElsewhere(player, spot))
    return [spot, ...witnesses].every((place) => this.isElsewhere(teammate, place))
  }

  private observe(dt: number, figure: Figure, players: readonly OddityPlayer[]) {
    this.untilLook -= dt
    if (this.untilLook > 0) return
    this.untilLook = LOOK_EVERY
    const isSeen = players.some((player) => this.isInView(player, figure))
    figure.isSeen ||= isSeen
    figure.unseen = isSeen ? 0 : figure.unseen + LOOK_EVERY
    this.react(figure, players)
    const victim = players.find((player) => isNear(player, figure, LOOKALIKE.touchDistance))?.id ?? (figure.turned > LOOKALIKE.turnSeconds ? figure.watching : null)
    if (this.isExposed(figure, players)) this.vanish(isSeen)
    else if (victim) this.vanish(true, victim)
    else if (figure.unseen > LOOKALIKE.unseenSeconds[figure.isSeen ? 'after' : 'before'] && !figure.watching) this.vanish(false)
  }

  private react(figure: Figure, players: readonly OddityPlayer[]) {
    if (figure.watching) {
      figure.turned += LOOK_EVERY
      return
    }
    const { world } = this.sim
    const starer = players.find((player) => isFacing(world, player, figure, LOOKALIKE.range.farthest, BEAM.angle))
    figure.stared = starer ? figure.stared + LOOK_EVERY * (starer.light ? 2 : 1) : 0
    const visitor = players.find((player) => isFacing(world, player, figure, LOOKALIKE.noticeDistance, VIEW_CONE))
    figure.watching = (visitor ?? (figure.stared > LOOKALIKE.staredSeconds ? starer : undefined))?.id ?? null
  }

  private isExposed(figure: Figure, players: readonly OddityPlayer[]) {
    const teammate = players.find(({ id }) => id === figure.player)
    return !teammate || !this.isCalm() || !this.isAbsent(teammate, figure, players)
  }

  private vanish(isHeard: boolean, victim: string | null = null) {
    const { floor, x, z } = this.figure!
    this.figure = null
    this.rest()
    if (isHeard) this.sim.emit({ type: 'lookalike', act: victim ? 'lunged' : 'gone', player: victim, floor, x, z })
  }
}

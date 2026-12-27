import { EXIT, type Floor, MACHINES, isSolid, isUndergroundRoom, passages, rooms, stairs } from '../map/building.ts'
import { bearing, distance } from '../common/math.ts'
import { isWalkable } from '../map/grid.ts'
import { isOpenOn } from '../map/nav.ts'
import type { OddityPlayer } from './oddity.ts'
import { LOOK_EVERY, isFacing } from './oddityBehaviours.ts'
import { type Rng, between, createRng, pick } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { BEAM, LOOKALIKE } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import type { Body } from '../map/world.ts'

export type LookalikeView = { floor: Floor; x: number; z: number; yaw: number; player: string; watching: string | null }
type Figure = LookalikeView & { isSeen: boolean; unseen: number; lit: number; turned: number }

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
  private untilNext = 0
  private untilLook = 0
  private left = 0

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
    this.reset()
  }

  reset() {
    this.figure = null
    this.left = LOOKALIKE.perNight
    this.rest()
  }

  view(): LookalikeView | null {
    if (!this.figure) return null
    const { floor, x, z, yaw, player, watching } = this.figure
    return { floor, x, z, yaw, player, watching }
  }

  update(dt: number, players: readonly OddityPlayer[]) {
    if (this.figure) this.observe(dt, this.figure, players)
    else if (this.left > 0 && this.isCalm()) this.wait(dt, players)
  }

  private rest() {
    this.untilNext = between(this.rng, LOOKALIKE.restSeconds.least, LOOKALIKE.restSeconds.most)
  }

  private isCalm() {
    const { night, finale, hasTruce, monster, players } = this.sim
    return hasDanger(night, 'lookalike') && !finale && !hasTruce && calmStates.includes(monster.state) && ![...players.values()].some(({ status }) => status === 'downed')
  }

  private wait(dt: number, players: readonly OddityPlayer[]) {
    this.untilNext -= dt
    if (this.untilNext > 0) return
    this.untilNext = LOOKALIKE.retrySeconds
    this.figure = this.appear(players)
  }

  private appear(players: readonly OddityPlayer[]): Figure | null {
    if (players.length < 2) return null
    const witness = pick(this.rng, players)
    const spots = corners.filter((corner) => this.isFree(corner, witness, players))
    if (spots.length === 0) return null
    const spot = pick(this.rng, spots)
    const absent = players.filter((player) => player !== witness && this.isElsewhere(player, witness) && this.isAbsent(player, spot, players))
    if (absent.length === 0) return null
    const yaw = bearing(witness, spot) + between(this.rng, -LEAN, LEAN)
    return { ...spot, yaw, player: pick(this.rng, absent).id, watching: null, isSeen: false, unseen: 0, lit: 0, turned: 0 }
  }

  private isFree(spot: Body, witness: OddityPlayer, players: readonly OddityPlayer[]) {
    const { nearest, farthest } = LOOKALIKE.range
    if (!isNear(spot, witness, farthest) || !isOpenOn(this.sim.night, spot) || !this.sim.world.clear(spot.floor, witness, spot, 1.5)) return false
    return !players.some((player) => isNear(spot, player, nearest) || this.isSeenBy(player, spot))
  }

  private isSeenBy(player: OddityPlayer, spot: Body) {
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
    const isSeen = players.some((player) => this.isSeenBy(player, figure))
    figure.isSeen ||= isSeen
    figure.unseen = isSeen ? 0 : figure.unseen + LOOK_EVERY
    this.react(figure, players)
    if (this.isExposed(figure, players)) this.vanish(isSeen)
    else if (figure.turned > LOOKALIKE.turnSeconds) this.vanish(true)
    else if (figure.unseen > LOOKALIKE.unseenSeconds[figure.isSeen ? 'after' : 'before'] && !figure.watching) this.vanish(false)
  }

  private react(figure: Figure, players: readonly OddityPlayer[]) {
    if (figure.watching) {
      figure.turned += LOOK_EVERY
      return
    }
    const { world } = this.sim
    const holder = players.find((player) => player.light && isFacing(world, player, figure, BEAM.range, BEAM.angle))
    figure.lit = holder ? figure.lit + LOOK_EVERY : 0
    const visitor = players.find((player) => isFacing(world, player, figure, LOOKALIKE.noticeDistance, VIEW_CONE))
    figure.watching = (visitor ?? (figure.lit > LOOKALIKE.litSeconds ? holder : undefined))?.id ?? null
  }

  private isExposed(figure: Figure, players: readonly OddityPlayer[]) {
    const teammate = players.find(({ id }) => id === figure.player)
    return !teammate || !this.isCalm() || !this.isAbsent(teammate, figure, players) || players.some((player) => isNear(player, figure, LOOKALIKE.touchDistance))
  }

  private vanish(isHeard: boolean) {
    const { floor, x, z, isSeen } = this.figure!
    this.figure = null
    if (isSeen) {
      this.left--
      this.rest()
    }
    if (isHeard) this.sim.emit({ type: 'lookalike', floor, x, z })
  }
}

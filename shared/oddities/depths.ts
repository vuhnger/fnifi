import { clamp, bearing, distance, roundToHundredths } from '../common/math.ts'
import { type Rng, between, createRng, pick, shuffled } from '../common/rng.ts'
import { BEAM, DEPTHS } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { stageScare } from '../game/staging.ts'
import { type ScareKind, isUnharmed } from '../game/state.ts'
import { descents, isSolid, isUnderground, rooms } from '../map/building.ts'
import { doorAt, isWalkable } from '../map/nav.ts'
import { UNDERGROUND } from '../map/underground.ts'
import type { Body } from '../map/world.ts'
import { dumpsters } from '../objects/dumpsters.ts'
import { type Shout, shouts } from '../player/shouts.ts'
import { VIEW_CONE, isFacing } from './oddityBehaviours.ts'
import { type Pursuer, createPursuer, nextStep, strideTowards } from './pursuit.ts'

type Mood = 'still' | 'creep' | 'lure' | 'chase' | 'feint'
export type FigureView = Body & { id: number; player: string; yaw: number; speed: number; mood: Mood }
export type DepthsView = { dread: number; figures: FigureView[] }
type Act = 'entered' | 'lid' | 'gone' | 'rose' | 'taken' | 'woke' | 'expelled'
export type HauntEvent = Body & { type: 'haunt'; player: string } & ({ act: Act } | { act: 'call'; as: string; call: Shout })

type Figure = FigureView & Pursuer & { age: number; seen: number; turned: number; untilCall: number }
type Haunt = { since: number; untilFigure: number; untilScare: number; mercy: number; blackLeft: number; figures: Figure[] }
type Span = Record<'calm' | 'worst', readonly [number, number]>

const LAIR_SPACING = 2.4
const LID_RANGE = 24
const FEINT_REACH = 1.8
const FIRST_FIGURE_SECONDS = 7
const FIRST_SCARE_SECONDS = 12
const EASY_UNTIL = 0.2
const scares: readonly ScareKind[] = ['flicker', 'whisper', 'steps', 'roll', 'slam', 'behind']
const noises = ['call', 'lid'] as const

const lairs: readonly Body[] = rooms
  .filter((room) => room.floor === UNDERGROUND && !isSolid(room))
  .flatMap(({ rects }) => rects)
  .flatMap(({ x0, x1, z0, z1 }) => {
    const [columns, rows] = [Math.floor((x1 - x0) / LAIR_SPACING), Math.floor((z1 - z0) / LAIR_SPACING)]
    return Array.from({ length: columns * rows }, (_, index) => ({ floor: UNDERGROUND, x: x0 + ((index % columns) + 0.5) * LAIR_SPACING, z: z0 + (Math.floor(index / columns) + 0.5) * LAIR_SPACING }))
  })
  .filter((body) => isWalkable(body) && doorAt(body) < 0)

const mix = (calm: number, worst: number, dread: number) => calm + (worst - calm) * dread

export class Depths {
  private readonly sim: Simulation
  private readonly rng: Rng
  private readonly haunts = new Map<string, Haunt>()
  private nextFigure = 1
  private isSealed = false

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
  }

  reset() {
    this.haunts.clear()
    this.isSealed = false
  }

  view(viewer?: string): DepthsView | null {
    const player = viewer === undefined ? undefined : this.sim.players.get(viewer)
    const haunt = player && isUnderground(player.body) && this.haunts.get(player.id)
    if (!haunt) return null
    const figures = haunt.figures.map(({ id, player: copied, floor, x, z, yaw, speed, mood }) => ({ id, player: copied, floor, x: roundToHundredths(x), z: roundToHundredths(z), yaw: roundToHundredths(yaw), speed, mood }))
    return { dread: roundToHundredths(this.dreadOf(haunt)), figures }
  }

  update(dt: number) {
    if (this.sim.finale && !this.isSealed) this.seal()
    for (const player of this.sim.players.values()) {
      if (isUnderground(player.body) && isUnharmed(player)) this.haunt(player, dt)
      else this.haunts.get(player.id)?.figures.splice(0)
    }
  }

  private seal() {
    this.isSealed = true
    this.sim.lockDoors(descents, true)
    for (const player of this.sim.players.values()) {
      if (!isUnderground(player.body)) continue
      player.taken = null
      player.hold = null
      player.body = { ...this.sim.universe.exit() }
      this.tell(player, 'expelled', player.body)
    }
  }

  private dreadOf({ since }: Haunt) {
    return clamp(since / DEPTHS.worstAfter, 0, 1)
  }

  private enter(player: Player): Haunt {
    const haunt = { since: 0, untilFigure: FIRST_FIGURE_SECONDS, untilScare: FIRST_SCARE_SECONDS, mercy: 0, blackLeft: 0, figures: [] }
    this.haunts.set(player.id, haunt)
    this.tell(player, 'entered', player.body)
    return haunt
  }

  private haunt(player: Player, dt: number) {
    const haunt = this.haunts.get(player.id) ?? this.enter(player)
    if (haunt.blackLeft > 0) return this.wake(player, haunt, dt)
    haunt.since = player.bag.includes('sack') ? DEPTHS.worstAfter : haunt.since + dt
    haunt.mercy -= dt
    haunt.untilFigure -= dt
    haunt.untilScare -= dt
    for (const figure of [...haunt.figures]) if (haunt.figures.includes(figure)) this.moods[figure.mood](figure, player, haunt, dt)
    const dread = this.dreadOf(haunt)
    if (haunt.untilFigure <= 0) {
      haunt.untilFigure = this.draw(DEPTHS.figureSeconds, dread)
      if (haunt.figures.length < Math.round(mix(DEPTHS.figures.least, DEPTHS.figures.most, dread))) this.appear(player, haunt)
    }
    if (haunt.untilScare > 0) return
    haunt.untilScare = this.draw(DEPTHS.scareSeconds, dread)
    this.startle(player)
  }

  private draw({ calm, worst }: Span, dread: number) {
    return between(this.rng, mix(calm[0], worst[0], dread), mix(calm[1], worst[1], dread))
  }

  private tell(player: Player, act: Act, { floor, x, z }: Body) {
    this.sim.emit({ type: 'haunt', act, player: player.id, floor, x, z })
  }

  private someoneElse({ id }: Player) {
    const others = [...this.sim.players.values()].filter((other) => other.id !== id && other.status !== 'away')
    return others.length > 0 ? pick(this.rng, others).id : id
  }

  private sees(player: Player, spot: Body, range = Infinity, cone = VIEW_CONE) {
    return isFacing(this.sim.world, { ...player.body, id: player.id, yaw: player.yaw, light: true }, spot, range, cone)
  }

  private lairNear(player: Player, isClear: boolean) {
    const { nearest, farthest } = DEPTHS.range
    return shuffled(this.rng, lairs).find((lair) => {
      const away = distance(lair, player.body)
      return away > nearest && away < farthest && !this.sees(player, lair) && (!isClear || this.sim.world.clear(UNDERGROUND, player.body, lair, 1.5))
    })
  }

  private appear(player: Player, haunt: Haunt) {
    const isEasy = haunt.mercy > 0 || this.dreadOf(haunt) < EASY_UNTIL
    const mood = pick<Mood>(this.rng, isEasy ? ['still'] : ['still', 'creep', 'creep', 'lure', 'feint'])
    const lair = this.lairNear(player, mood !== 'lure')
    if (!lair) return
    const yaw = bearing(lair, player.body) + (mood === 'still' ? Math.PI : 0)
    haunt.figures.push({ ...createPursuer(lair), id: this.nextFigure++, player: this.someoneElse(player), yaw, speed: 0, mood, age: 0, seen: 0, turned: 0, untilCall: 0 })
  }

  private vanish(figure: Figure, player: Player, haunt: Haunt, isHeard: boolean) {
    haunt.figures = haunt.figures.filter((other) => other !== figure)
    if (isHeard) this.tell(player, 'gone', figure)
  }

  private readonly moods: Record<Mood, (figure: Figure, player: Player, haunt: Haunt, dt: number) => void> = {
    still: (figure, player, haunt, dt) => {
      figure.age += dt
      const isNoticed = distance(figure, player.body) < DEPTHS.turnDistance && this.sees(player, figure)
      if (isNoticed || figure.turned > 0) {
        figure.turned += dt
        figure.yaw = bearing(figure, player.body)
      }
      if (figure.turned > DEPTHS.turnSeconds) this.vanish(figure, player, haunt, true)
      else if (figure.age > DEPTHS.stillSeconds && !this.sees(player, figure)) this.vanish(figure, player, haunt, false)
    },
    creep: (figure, player, haunt, dt) => {
      if (this.sim.isLit(player) && this.sees(player, figure, BEAM.range * 1.5, BEAM.angle * 2)) {
        figure.speed = 0
        figure.seen += dt
        if (figure.seen > DEPTHS.staredSeconds) this.vanish(figure, player, haunt, true)
        return
      }
      this.approach(figure, player, mix(DEPTHS.creepSpeed.calm, DEPTHS.creepSpeed.worst, this.dreadOf(haunt)), dt)
      if (this.reaches(figure, player)) this.take(player, haunt, figure)
      else if (distance(figure, player.body) > DEPTHS.range.forget) this.vanish(figure, player, haunt, false)
    },
    lure: (figure, player, haunt, dt) => {
      figure.untilCall -= dt
      if (figure.untilCall <= 0) {
        figure.untilCall = DEPTHS.callSeconds
        this.call(player, figure, 'help', figure.player)
      }
      const away = figure.floor === player.body.floor ? distance(figure, player.body) : Infinity
      if (away < DEPTHS.wakeDistance) {
        Object.assign(figure, { mood: 'chase', age: 0 })
        this.tell(player, 'rose', figure)
      } else if (away > DEPTHS.range.forget) this.vanish(figure, player, haunt, false)
    },
    chase: (figure, player, haunt, dt) => {
      figure.age += dt
      this.approach(figure, player, DEPTHS.rushSpeed, dt)
      if (this.reaches(figure, player)) this.take(player, haunt, figure)
      else if (figure.age > DEPTHS.rushSeconds) this.vanish(figure, player, haunt, true)
    },
    feint: (figure, player, haunt, dt) => {
      figure.age += dt
      this.approach(figure, player, DEPTHS.rushSpeed, dt)
      if (distance(figure, player.body) < FEINT_REACH || figure.age > DEPTHS.rushSeconds) this.vanish(figure, player, haunt, true)
    },
  }

  private approach(figure: Figure, player: Player, speed: number, dt: number) {
    const { world } = this.sim
    const target = nextStep(figure, player.body, dt, (door) => (world.doorOpen[door] && !descents.includes(door) ? 0 : Infinity))
    const next = target ? strideTowards(world, figure, target, speed * dt) : figure
    figure.speed = roundToHundredths(distance(next, figure) / dt)
    figure.yaw = bearing(figure, player.body)
    Object.assign(figure, { floor: next.floor, x: next.x, z: next.z })
  }

  private reaches(figure: Figure, { body }: Player) {
    return figure.floor === body.floor && distance(figure, body) < DEPTHS.reach
  }

  private take(player: Player, haunt: Haunt, figure: Figure) {
    this.tell(player, 'taken', figure)
    this.sim.release(player)
    const sacks = player.bag.filter((kind) => kind === 'sack')
    player.bag = player.bag.filter((kind) => kind !== 'sack')
    const from = { ...player.body }
    const spots = shuffled(this.rng, lairs)
    player.body = { ...(spots.find((lair) => distance(lair, from) > DEPTHS.dragDistance) ?? spots[0]) }
    for (let i = 0; i < sacks.length; i++) this.sim.sacks.hide(from)
    player.taken = 'out'
    player.torchBackAt = this.sim.time + DEPTHS.blackSeconds + DEPTHS.torchSeconds
    haunt.figures = []
    haunt.blackLeft = DEPTHS.blackSeconds
  }

  private wake(player: Player, haunt: Haunt, dt: number) {
    haunt.blackLeft -= dt
    if (haunt.blackLeft > 0) return
    player.taken = null
    haunt.mercy = DEPTHS.mercySeconds
    this.tell(player, 'woke', player.body)
  }

  private call(player: Player, { floor, x, z }: Body, call: Shout, as = this.someoneElse(player)) {
    this.sim.emit({ type: 'haunt', act: 'call', player: player.id, as, call, floor, x, z })
  }

  private startle(player: Player) {
    for (const kind of shuffled(this.rng, [...scares, ...noises])) {
      const isStaged = kind === 'call' ? this.callFromDark(player) : kind === 'lid' ? this.slamLid(player) : this.scare(player, kind)
      if (isStaged) return
    }
  }

  private scare(player: Player, kind: ScareKind) {
    const place = stageScare(kind, player, this.sim, this.rng)
    if (place) this.sim.emit({ type: 'scare', kind, player: player.id, ...place })
    return place !== null
  }

  private callFromDark(player: Player) {
    const lair = this.lairNear(player, false)
    if (lair) this.call(player, lair, pick(this.rng, shouts))
    return lair !== undefined
  }

  private slamLid(player: Player) {
    const near = dumpsters.filter((spot) => distance(spot, player.body) < LID_RANGE && !this.sees(player, spot))
    if (near.length > 0) this.tell(player, 'lid', pick(this.rng, near))
    return near.length > 0
  }
}

import { roomAt } from '../map/building.ts'
import { bearing, clamp, distance, roundToHundredths } from '../common/math.ts'
import { type Oddity, type OddityCue, type OddityEvent, type OddityKind, type OddityPlayer, type OddityView, type Site, ROBOT_SCARF, ROBOT_TRAIL } from './oddity.ts'
import { LOOK_EVERY, type Stage, type Surroundings, type Update, behaviours, isFacing } from './oddityBehaviours.ts'
import { sites } from './odditySites.ts'
import { aisles, planRobotRoute } from './robotRoutes.ts'
import { type Rng, between, createRng, pick, shuffled } from '../common/rng.ts'
import type { MonsterState } from '../game/state.ts'
import type { Body } from '../map/world.ts'

export type OddityContext = { elapsed: number; powered: boolean; players: readonly OddityPlayer[]; monster: (Body & { state: MonsterState }) | null; venue?: Pick<Site, 'floor' | 'room'> | null }

export const CHASE_QUIET = 25
const PLAN_EVERY = 0.5
const WIDEN_AFTER = 16
const POWERED = new Set<OddityKind>(['printer', 'coffee', 'lift', 'projector'])

type Big = 'lecture' | 'robot'
type Small = Exclude<OddityKind, Big>
type NightPlan = { big: Big[]; small: Small[]; smallGap: [number, number]; spacing: number; lure: number; robotVariants: number[] }

const calm: Small[] = ['printer', 'coffee', 'lift', 'projector']
const strange: Small[] = [...calm, 'steps', 'chairs']
const uncanny: Small[] = [...strange, 'sleeper', 'steps', 'sleeper']
const busiest: NightPlan = { big: ['lecture', 'robot', 'lecture', 'robot', 'lecture'], small: uncanny, smallGap: [24, 40], spacing: 9, lure: 0.3, robotVariants: [ROBOT_SCARF, ROBOT_TRAIL | ROBOT_SCARF] }
export const oddityNights: NightPlan[] = [
  { big: ['robot', 'lecture'], small: calm, smallGap: [55, 80], spacing: 15, lure: 0.1, robotVariants: [0] },
  { big: ['lecture', 'robot', 'lecture'], small: strange, smallGap: [44, 66], spacing: 13, lure: 0.15, robotVariants: [0] },
  { big: ['robot', 'lecture', 'robot', 'lecture'], small: uncanny, smallGap: [36, 56], spacing: 11, lure: 0.2, robotVariants: [0, ROBOT_TRAIL] },
  { big: ['lecture', 'robot', 'lecture', 'robot'], small: uncanny, smallGap: [30, 46], spacing: 10, lure: 0.25, robotVariants: [ROBOT_TRAIL, ROBOT_SCARF] },
  busiest,
  busiest,
  { ...busiest, smallGap: [20, 34], spacing: 8, lure: 0.35 },
  busiest,
]

const isBig = (kind: OddityKind): kind is Big => kind === 'lecture' || kind === 'robot'

export class Oddities {
  private readonly rng: Rng
  private readonly stage: Stage
  private readonly plan: NightPlan
  private readonly world: Surroundings
  private readonly active: { oddity: Oddity; update: Update }[] = []
  private readonly bigQueue: { at: number; kind: Big }[]
  private readonly smallDeck: Small[] = []
  private smallAt: number
  private events: OddityEvent[] = []
  private lure: Body | null = null
  private readonly visited = new Set<string>()
  private readonly used = new Set<string>()
  private sinceChase = CHASE_QUIET
  private sinceStart = Infinity
  private untilPlan = 0
  private untilLook = 0
  private misses = 0
  private count = 0

  constructor(seed: number, night: number, world: Surroundings) {
    this.rng = createRng(seed * 31 + night * 6151)
    this.plan = oddityNights[clamp(night, 1, oddityNights.length) - 1]
    this.world = world
    this.stage = { rng: this.rng, world, robotVariants: this.plan.robotVariants, emit: (oddity, cue, at = oddity) => this.emit(oddity, cue, at) }
    const share = 420 / this.plan.big.length
    this.bigQueue = this.plan.big.map((kind, index) => ({ kind, at: 28 + share * index + between(this.rng, 0, share * 0.35) }))
    this.smallAt = between(this.rng, 14, this.plan.smallGap[0])
  }

  view(): OddityView[] {
    return this.active
      .filter(({ oddity }) => oddity.kind !== 'steps')
      .map(({ oddity: { id, kind, floor, x, z, yaw, phase, age, span, variant, line } }) => ({
        id, kind, floor, x: roundToHundredths(x), z: roundToHundredths(z), yaw: roundToHundredths(yaw), phase, progress: roundToHundredths(Math.min(1, age / span)), variant, ...(line !== undefined && { line }),
      }))
  }

  seatSleeper(site: Site) {
    const present = this.active.findIndex(({ oddity }) => oddity.kind === 'sleeper')
    if (present >= 0) this.active.splice(present, 1)
    this.place('sleeper', site, [])
  }

  drain(): OddityEvent[] {
    const events = this.events
    this.events = []
    return events
  }

  takeLure(): Body | null {
    const lure = this.lure
    this.lure = null
    return lure
  }

  update(dt: number, context: OddityContext) {
    const hunting = context.monster?.state === 'chase' || context.monster?.state === 'attack'
    this.sinceChase = hunting ? 0 : this.sinceChase + dt
    this.sinceStart += dt
    this.untilLook -= dt
    const look = this.untilLook <= 0
    if (look) {
      this.untilLook = LOOK_EVERY
      for (const player of context.players) this.visited.add(`${player.floor}${roomAt(player.floor, player.x, player.z)?.id}`)
    }
    for (const { oddity, update } of this.active) {
      oddity.age += dt
      if (look) this.observe(oddity, context.players)
      if (POWERED.has(oddity.kind) && !context.powered && oddity.phase !== 'rest') oddity.done = true
      else update({ dt, look, over: oddity.age >= oddity.span, hunting, players: context.players })
    }
    for (let index = this.active.length - 1; index >= 0; index--) if (this.active[index].oddity.done) this.retire(index)
    this.untilPlan -= dt
    if (this.untilPlan > 0) return
    this.untilPlan = PLAN_EVERY
    this.schedule(context)
  }

  private retire(index: number) {
    const [{ oddity: { kind, floor, x, z } }] = this.active.splice(index, 1)
    if (kind !== 'steps' && this.rng() < this.plan.lure) this.lure = { floor, x, z }
  }

  private schedule(context: OddityContext) {
    if (this.sinceChase < CHASE_QUIET || this.sinceStart < this.plan.spacing || context.players.length === 0) return
    const next = this.bigQueue[0]
    if (next && context.elapsed >= next.at && !this.active.some(({ oddity }) => isBig(oddity.kind)) && this.begin(next.kind, context)) {
      this.bigQueue.shift()
      return
    }
    if (context.elapsed < this.smallAt || this.active.filter(({ oddity }) => !isBig(oddity.kind)).length >= 2) return
    const position = this.smallDeck.findIndex((kind) => !this.active.some(({ oddity }) => oddity.kind === kind) && this.begin(kind, context))
    if (position < 0) {
      this.misses++
      if (this.smallDeck.length < this.plan.small.length) this.smallDeck.push(...shuffled(this.rng, this.plan.small))
      return
    }
    this.smallDeck.splice(position, 1)
    this.smallAt = context.elapsed + between(this.rng, ...this.plan.smallGap)
  }

  private begin(kind: OddityKind, context: OddityContext): boolean {
    if (POWERED.has(kind) && !context.powered) return false
    const site = this.findSite(kind, context)
    if (!site) return false
    this.used.add(`${kind}${site.floor}${site.room}`)
    this.sinceStart = 0
    this.misses = 0
    this.place(kind, site, context.players)
    return true
  }

  private place(kind: OddityKind, site: Site, players: readonly OddityPlayer[]) {
    const oddity: Oddity = { ...site, id: ++this.count, kind, phase: 'still', age: 0, span: 1, done: false, seen: 0, unseen: 0 }
    this.active.push({ oddity, update: behaviours[kind](oddity, this.stage, players) })
  }

  private emit(oddity: Oddity, cue: OddityCue, { floor, x, z }: Body) {
    this.events.push({ type: 'oddity', kind: oddity.kind, cue, floor, x: roundToHundredths(x), z: roundToHundredths(z), ...(oddity.line !== undefined && { line: oddity.line }) })
  }

  private isWatched(target: Body & { room?: string }, players: readonly OddityPlayer[]) {
    return players.some((player) => (target.room && player.floor === target.floor && roomAt(player.floor, player.x, player.z)?.id === target.room && distance(player, target) < 14) || isFacing(this.world, player, target, 32, 0.95))
  }

  private observe(oddity: Oddity, players: readonly OddityPlayer[]) {
    const isSeen = this.isWatched(oddity.kind === 'chairs' ? oddity : { ...oddity, room: undefined }, players)
    if (isSeen) oddity.seen += LOOK_EVERY
    oddity.unseen = isSeen ? 0 : oddity.unseen + LOOK_EVERY
  }

  private findSite(kind: OddityKind, context: OddityContext): Site | null {
    if (kind === 'robot') return this.robotSite(context)
    if (kind === 'steps') return this.stepsSite(context)
    return this.choose(kind, context)
  }

  private suits(site: Body & { room: string }, { players, monster }: OddityContext, near: number, far: number) {
    const distances = players.filter((player) => player.floor === site.floor).map((player) => distance(player, site))
    if (distances.length === 0 || Math.min(...distances) < near || Math.min(...distances) > far) return false
    if (monster && monster.state !== 'absent' && monster.floor === site.floor && distance(monster, site) < 9) return false
    return !this.isWatched(site, players)
  }

  private choose(kind: Exclude<OddityKind, 'robot' | 'steps'>, context: OddityContext): Site | null {
    const wide = this.misses > WIDEN_AFTER
    const fits = shuffled(this.rng, sites[kind]).filter((site) => !(site.floor === context.venue?.floor && site.room === context.venue.room) && this.suits(site, context, wide ? 7 : 10, wide ? 42 : 30))
    const fresh = fits.filter((site) => !this.used.has(`${kind}${site.floor}${site.room}`))
    if (kind === 'chairs') return fits.find((site) => this.visited.has(`${site.floor}${site.room}`)) ?? null
    return fresh[0] ?? fits[0] ?? null
  }

  private robotSite(context: OddityContext): Site | null {
    const player = pick(this.rng, context.players)
    const around = aisles.filter((body) => body.floor === player.floor && distance(body, player) > 12 && distance(body, player) < 30)
    for (const body of shuffled(this.rng, around).slice(0, 4)) {
      const site = { ...body, yaw: bearing(body, player), room: roomAt(body.floor, body.x, body.z)!.id, variant: 0 }
      if (this.suits(site, context, 10, 30) && planRobotRoute(this.rng, this.world.shutters, site, player)) return site
    }
    return null
  }

  private stepsSite({ players }: OddityContext): Site | null {
    const lonely = players.filter((player) => players.every((other) => other === player || other.floor !== player.floor || distance(other, player) > 9))
    if (lonely.length === 0) return null
    const { floor, x, z, yaw } = pick(this.rng, lonely)
    return { floor, x, z, yaw, room: roomAt(floor, x, z)?.id ?? '', variant: 0 }
  }
}

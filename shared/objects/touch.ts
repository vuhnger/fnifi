import type { Floor } from '../map/building.ts'
import { type PropModel, props } from '../map/furniture/furniture.ts'
import { distance } from '../common/math.ts'
import { type Rng, between, createRng, pick, shuffled } from '../common/rng.ts'
import { ACTION_REACH, EYE_STANDING, type ItemKind, TOUCH, goods, isBottle } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { Body } from '../map/world.ts'

type Fitting = { kind: string; height: number; radius: number }
type Outcome = { kind: TouchKind; weight: number; seconds: number; noise: number; isSpontaneous?: boolean; isFinal?: boolean }

const fittings = {
  washbasin: { kind: 'tap', height: 0.95, radius: 0.3 },
  toiletBowl: { kind: 'toilet', height: 0.7, radius: 0.35 },
  stall: { kind: 'stall', height: 1.3, radius: 0.45 },
  bin: { kind: 'bin', height: 0.75, radius: 0.3 },
  cabinet: { kind: 'cabinet', height: 1.1, radius: 0.5 },
  printer: { kind: 'printer', height: 1, radius: 0.4 },
  monitor: { kind: 'monitor', height: 0.25, radius: 0.22 },
  extinguisher: { kind: 'extinguisher', height: 0.35, radius: 0.3 },
  bookshelf: { kind: 'bookshelf', height: 1.2, radius: 0.7 },
  whiteboard: { kind: 'whiteboard', height: 0.6, radius: 0.7 },
  screen: { kind: 'projector', height: 0.8, radius: 0.8 },
  fridge: { kind: 'fridge', height: 1.2, radius: 0.45 },
  box: { kind: 'box', height: 0.25, radius: 0.28 },
  sofa: { kind: 'sofa', height: 0.4, radius: 0.5 },
  longSofa: { kind: 'sofa', height: 0.4, radius: 0.6 },
  armChair: { kind: 'sofa', height: 0.4, radius: 0.4 },
  range: { kind: 'burner', height: 0.9, radius: 0.45 },
  potSink: { kind: 'cat', height: 1, radius: 0.32 },
  serverRack: { kind: 'rack', height: 1.2, radius: 0.4 },
  keg: { kind: 'keg', height: 0.4, radius: 0.28 },
  phone: { kind: 'phone', height: 0.06, radius: 0.18 },
  vendingMachine: { kind: 'vending', height: 1.3, radius: 0.7 },
  handDryer: { kind: 'dryer', height: 0.16, radius: 0.22 },
} as const satisfies Partial<Record<PropModel, Fitting>>

export type TouchKind = (typeof fittings)[keyof typeof fittings]['kind']
type Touchable = Body & { id: number; kind: TouchKind; y: number; yaw: number; radius: number }

export const outcomes = {
  clearWater: { kind: 'tap', weight: 3, seconds: 5, noise: 3, isSpontaneous: true },
  rustyWater: { kind: 'tap', weight: 2, seconds: 6, noise: 3 },
  blackWater: { kind: 'tap', weight: 1, seconds: 7, noise: 3, isSpontaneous: true },
  dryPipes: { kind: 'tap', weight: 1, seconds: 4, noise: 8 },
  flush: { kind: 'toilet', weight: 3, seconds: 7, noise: 8, isSpontaneous: true },
  gurgle: { kind: 'toilet', weight: 1, seconds: 4, noise: 4, isSpontaneous: true },
  silence: { kind: 'stall', weight: 3, seconds: 3, noise: 3 },
  knockBack: { kind: 'stall', weight: 2, seconds: 5, noise: 3 },
  stallFlush: { kind: 'stall', weight: 1, seconds: 7, noise: 6, isSpontaneous: true },
  emptyBin: { kind: 'bin', weight: 4, seconds: 2, noise: 4 },
  bottleFound: { kind: 'bin', weight: 1, seconds: 2, noise: 5 },
  rattlingBin: { kind: 'bin', weight: 1, seconds: 3, noise: 8, isSpontaneous: true },
  emptyDrawers: { kind: 'cabinet', weight: 3, seconds: 2, noise: 4 },
  batteryFound: { kind: 'cabinet', weight: 1, seconds: 2, noise: 4 },
  fallenFolders: { kind: 'cabinet', weight: 2, seconds: 20, noise: 7, isSpontaneous: true },
  printedPage: { kind: 'printer', weight: 3, seconds: 30, noise: 7, isSpontaneous: true },
  paperJam: { kind: 'printer', weight: 1, seconds: 5, noise: 8 },
  wokenScreen: { kind: 'monitor', weight: 1, seconds: 12, noise: 0, isSpontaneous: true },
  powder: { kind: 'extinguisher', weight: 1, seconds: 9, noise: 14, isFinal: true },
  openedBook: { kind: 'bookshelf', weight: 2, seconds: 3, noise: 2 },
  fallenBook: { kind: 'bookshelf', weight: 1, seconds: 20, noise: 7, isSpontaneous: true },
  stainedBoard: { kind: 'whiteboard', weight: 1, seconds: 3, noise: 1 },
  rewrittenBoard: { kind: 'whiteboard', weight: 2, seconds: 45, noise: 2, isSpontaneous: true },
  projectedSlide: { kind: 'projector', weight: 1, seconds: 24, noise: 3, isSpontaneous: true },
  openFridge: { kind: 'fridge', weight: 1, seconds: 7, noise: 4, isSpontaneous: true },
  emptyBox: { kind: 'box', weight: 3, seconds: 2, noise: 3 },
  mouseInBox: { kind: 'box', weight: 1, seconds: 4, noise: 4, isSpontaneous: true },
  warmSeat: { kind: 'sofa', weight: 1, seconds: 3, noise: 1 },
  litBurner: { kind: 'burner', weight: 1, seconds: 16, noise: 2, isSpontaneous: true },
  washedCat: { kind: 'cat', weight: 3, seconds: 5.5, noise: 6 },
  howlingCat: { kind: 'cat', weight: 1, seconds: 5.5, noise: 14 },
  callingCat: { kind: 'cat', weight: 0, seconds: 1.5, noise: 0, isSpontaneous: true },
  failingRack: { kind: 'rack', weight: 1, seconds: 12, noise: 4, isSpontaneous: true },
  hissingKeg: { kind: 'keg', weight: 1, seconds: 4, noise: 6, isSpontaneous: true },
  deadLine: { kind: 'phone', weight: 2, seconds: 3, noise: 1 },
  strangeVoice: { kind: 'phone', weight: 2, seconds: 6, noise: 2 },
  ringingPhone: { kind: 'phone', weight: 0, seconds: TOUCH.ringSeconds, noise: 0, isSpontaneous: true },
  answeredPhone: { kind: 'phone', weight: 0, seconds: 6, noise: 2 },
  vendedItem: { kind: 'vending', weight: 0, seconds: 3, noise: 16 },
  turningSpirals: { kind: 'vending', weight: 1, seconds: 6, noise: 5, isSpontaneous: true },
  roaringDryer: { kind: 'dryer', weight: 1, seconds: 7, noise: 13, isSpontaneous: true },
} as const satisfies Record<string, Outcome>

export const catCalls = { washedCat: [0.9, 3.4], howlingCat: [0.5, 1.9, 3.5], callingCat: [0] } as const satisfies Partial<Record<keyof typeof outcomes, readonly number[]>>
export type CatCall = keyof typeof catCalls

export type TouchOutcome = keyof typeof outcomes
export type TouchEvent = Body & { type: 'touch'; touch: number; outcome: TouchOutcome; line: number; player: string | null }

const LINES = 5040
const outcomeNames = Object.keys(outcomes) as TouchOutcome[]
const getPlan = (outcome: TouchOutcome): Outcome => outcomes[outcome]
const electric: ReadonlySet<TouchKind> = new Set<TouchKind>(['printer', 'monitor', 'projector', 'rack', 'vending', 'dryer'])
const plain: Partial<Record<TouchOutcome, TouchOutcome>> = { bottleFound: 'emptyBin', batteryFound: 'emptyDrawers' }

const isFitting = (model: PropModel): model is keyof typeof fittings => model in fittings

export const touchables: readonly Touchable[] = props.flatMap(({ id, model, floor, x, y, z, yaw }) => {
  if (!isFitting(model)) return []
  const { kind, height, radius } = fittings[model]
  return [{ id, kind, floor, x, y: y + height, z, yaw, radius }]
})

const byId = new Map(touchables.map((touchable) => [touchable.id, touchable]))
const byFloor = Map.groupBy(touchables, ({ floor }) => floor)

export const touchablesOn = (floor: Floor) => byFloor.get(floor) ?? []
export const canAnswer = ({ kind }: Touchable, isPowered: boolean) => isPowered || !electric.has(kind)

export class Touches {
  private readonly sim: Simulation
  private rng: Rng = createRng(0)
  private readonly decks = new Map<TouchKind, TouchOutcome[]>()
  private readonly busyUntil = new Map<number, number>()
  private finds = 0
  private restlessIn = 0
  private ringing: { phone: Touchable; rings: number; nextAt: number } | null = null

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset(seed: number) {
    this.rng = createRng(seed)
    this.decks.clear()
    this.busyUntil.clear()
    this.finds = TOUCH.findsPerNight
    this.restlessIn = this.restlessGap()
    this.ringing = null
  }

  touch(player: Player, id: number) {
    const touchable = this.reach(player, id)
    if (!touchable) return
    const isRinging = this.ringing?.phone === touchable
    if (!isRinging && !this.isReady(touchable)) return
    if (isRinging) this.ringing = null
    const outcome = isRinging ? 'answeredPhone' : this.settle(this.draw(touchable.kind), player)
    this.play(touchable, outcome, player.id)
    this.sim.noise(player.body, getPlan(outcome).noise)
    if (outcome === 'clearWater') player.stench = Math.max(0, player.stench - TOUCH.washes)
    if (outcome === 'powder') this.blind(player)
  }

  buy(player: Player, id: number, choice: number) {
    const machine = this.reach(player, id)
    const good = goods[choice]
    if (machine?.kind !== 'vending' || !good || !this.isReady(machine) || !this.sim.sell(player, good)) return
    this.play(machine, 'vendedItem', player.id)
    this.sim.noise(player.body, outcomes.vendedItem.noise)
  }

  update(dt: number) {
    this.ring()
    this.restlessIn -= dt
    if (this.restlessIn > 0) return
    this.restlessIn = this.restlessGap()
    const { finale, monster } = this.sim
    if (finale || monster.state === 'chase' || monster.state === 'attack') return
    const players = this.sim.standing()
    if (players.length > 0) this.stir(pick(this.rng, players).body)
  }

  private reach({ body }: Player, id: number) {
    const touchable = byId.get(id)
    return touchable && touchable.floor === body.floor && distance(touchable, body) <= ACTION_REACH ? touchable : null
  }

  private stir(body: Body) {
    const near = touchablesOn(body.floor).filter((touchable) => {
      const gap = distance(touchable, body)
      return gap > TOUCH.restlessFrom && gap < TOUCH.restlessTo && this.isReady(touchable) && this.restlessOutcomes(touchable).length > 0
    })
    if (near.length === 0) return
    const kind = pick(this.rng, [...new Set(near.map((touchable) => touchable.kind))])
    const touchable = pick(this.rng, near.filter((other) => other.kind === kind))
    const outcome = pick(this.rng, this.restlessOutcomes(touchable))
    if (outcome === 'ringingPhone') this.ringing = { phone: touchable, rings: TOUCH.rings, nextAt: 0 }
    else this.play(touchable, outcome, null)
  }

  private ring() {
    const { ringing, sim } = this
    if (!ringing || sim.time < ringing.nextAt) return
    if (ringing.rings === 0) {
      this.ringing = null
      return sim.noise(ringing.phone, TOUCH.unansweredNoise)
    }
    this.ringing = { ...ringing, rings: ringing.rings - 1, nextAt: sim.time + TOUCH.ringSeconds }
    this.play(ringing.phone, 'ringingPhone', null)
  }

  private restlessOutcomes({ kind }: Touchable) {
    return outcomeNames.filter((name) => getPlan(name).kind === kind && getPlan(name).isSpontaneous)
  }

  private restlessGap() {
    return between(this.rng, TOUCH.restlessSeconds[0], TOUCH.restlessSeconds[1])
  }

  private isReady(touchable: Touchable) {
    return canAnswer(touchable, this.sim.powered) && (this.busyUntil.get(touchable.id) ?? 0) <= this.sim.time
  }

  private draw(kind: TouchKind) {
    const deck = this.decks.get(kind) ?? []
    if (deck.length === 0) deck.push(...shuffled(this.rng, outcomeNames.filter((name) => getPlan(name).kind === kind).flatMap((name) => Array<TouchOutcome>(getPlan(name).weight).fill(name))))
    this.decks.set(kind, deck)
    return deck.pop()!
  }

  private settle(outcome: TouchOutcome, player: Player) {
    const fallback = plain[outcome]
    return fallback && !this.find(player, outcome === 'batteryFound' ? (kind) => kind === 'battery' : isBottle) ? fallback : outcome
  }

  private find(player: Player, isWanted: (kind: ItemKind) => boolean) {
    if (this.finds <= 0) return false
    const hidden = this.sim.supplies.items.filter((item) => isWanted(item.kind) && this.sim.standing().every(({ body }) => body.floor !== item.floor || distance(body, item) > TOUCH.findsFrom))
    if (hidden.length === 0 || !this.sim.receive(player, pick(this.rng, hidden))) return false
    this.finds--
    return true
  }

  private play({ id, floor, x, z }: Touchable, outcome: TouchOutcome, player: string | null) {
    const { seconds, isFinal } = getPlan(outcome)
    this.busyUntil.set(id, isFinal ? Infinity : this.sim.time + seconds)
    this.sim.emit({ type: 'touch', touch: id, outcome, line: Math.floor(this.rng() * LINES), player, floor, x, z })
  }

  private blind({ body }: Player) {
    const { monster, world } = this.sim
    if (monster.state === 'absent' || monster.body.floor !== body.floor || distance(monster.body, body) > TOUCH.powderReach) return
    if (world.clear(body.floor, body, monster.body, EYE_STANDING)) monster.stun()
  }
}

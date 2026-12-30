import { clamp, distance } from '../common/math.ts'
import { type Rng, between, shuffled } from '../common/rng.ts'
import { TODDLER } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { ToddlerView } from '../game/state.ts'
import type { Body } from '../map/world.ts'
import { Toddler } from '../monster/toddler.ts'
import { Finale, Stage, bySize } from './finale.ts'
import { MusicBoxes } from './musicBoxes.ts'

const HALL_SPOTS: readonly Body[] = [{ floor: 0, x: 91.6, z: 3.4 }, { floor: 0, x: 102.2, z: 11.6 }, { floor: 0, x: 102.2, z: 3.6 }, { floor: 0, x: 91.6, z: 11.4 }, { floor: 0, x: 97, z: 12.6 }]
const BED_SPOTS: readonly Body[] = [{ floor: 0, x: 66.6, z: 16.8 }, { floor: 0, x: 80.4, z: 16.8 }, { floor: 0, x: 69.6, z: 15.4 }, { floor: 0, x: 77.4, z: 15.2 }, { floor: 0, x: 84, z: 17.4 }]
const RAIL: readonly Body[] = [TODDLER.seat, TODDLER.gate, TODDLER.turn, TODDLER.bed, { ...TODDLER.bed, x: 60 }]
const ARRIVED = 0.4
const OFF_RAIL = 0.8

const lengths = RAIL.slice(1).map((place, index) => distance(place, RAIL[index]))
const RAIL_LENGTH = lengths.reduce((sum, length) => sum + length, 0)

function placeAt(travelled: number): Body {
  let left = clamp(travelled, 0, RAIL_LENGTH)
  let index = 0
  while (index < lengths.length - 1 && left > lengths[index]) left -= lengths[index++]
  const [from, to, share] = [RAIL[index], RAIL[index + 1], left / lengths[index]]
  return { floor: from.floor, x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share }
}

const BED = RAIL_LENGTH - lengths[lengths.length - 1]

function findTravelled(place: Body) {
  let [best, nearest] = [0, Infinity]
  for (let travelled = 0; travelled <= RAIL_LENGTH; travelled += 0.5) {
    const away = distance(placeAt(travelled), place)
    if (away < nearest) [best, nearest] = [travelled, away]
  }
  return best
}

abstract class ToddlerStage extends Stage {
  protected readonly toddler: Toddler
  protected readonly rng: Rng
  protected readonly boxes: MusicBoxes

  constructor(sim: Simulation, toddler: Toddler, rng: Rng, spots: readonly Body[] = [], seconds = 0) {
    super(sim)
    this.toddler = toddler
    this.rng = rng
    this.boxes = new MusicBoxes(sim, spots, seconds)
  }

  protected abstract follow(dt: number): boolean

  update(dt: number) {
    this.boxes.update(dt)
    this.toddler.update(dt)
    return !this.toddler.isBusy && this.follow(dt)
  }

  protected search(dt: number, patience: number, calm: () => void) {
    const { toddler } = this
    const mover = toddler.restless()
    if (mover) return toddler.grab(mover)
    const [nearest] = toddler.seen()
    if (nearest) toddler.face(nearest.body, dt)
    if (toddler.since > patience) calm()
  }

  struggle(player: Player) {
    this.toddler.struggle(player)
  }

  hear(source: Body, radius: number) {
    if (radius >= TODDLER.loud) this.toddler.hear(source)
  }

  begin(player: Player, toy: number) {
    this.boxes.begin(player, toy)
  }

  wind(player: Player, toy: number) {
    this.boxes.wind(player, toy)
  }

  scene(): ToddlerView {
    const { body, yaw, mood, target } = this.toddler
    return { kind: 'toddler', ...body, yaw, mood, target, boxes: this.boxes.view() }
  }

  end() {
    this.boxes.letGo()
    this.toddler.letGo()
  }
}

class PlayStage extends ToddlerStage {
  private patience: number = TODDLER.coverSeconds[1]

  constructor(sim: Simulation, toddler: Toddler, rng: Rng) {
    super(sim, toddler, rng, shuffled(rng, HALL_SPOTS).slice(0, bySize(TODDLER.boxes, sim)), bySize(TODDLER.boxSeconds.play, sim))
    sim.setPower(true)
    toddler.settle(TODDLER.seat, 'cover')
  }

  protected follow(dt: number) {
    const { toddler } = this
    if (this.boxes.playing === 1) this.progress = Math.min(1, this.progress + dt / bySize(TODDLER.playSeconds, this.sim))
    if (toddler.mood === 'cover' && toddler.goBack(dt) && toddler.since > this.patience) toddler.turn('peek', 'giggle')
    else if (toddler.mood === 'peek' && toddler.since > TODDLER.peekSeconds) this.open()
    else if (toddler.mood === 'look') this.search(dt, this.patience, () => this.cover())
    return this.progress === 1
  }

  hear(source: Body, radius: number) {
    super.hear(source, radius)
    if (radius >= TODDLER.loud && this.toddler.mood === 'cover' && distance(source, this.toddler.body) < TODDLER.sight) this.patience = 0
  }

  private open() {
    this.patience = between(this.rng, ...TODDLER.lookSeconds)
    this.toddler.turn('look', 'look')
  }

  private cover() {
    this.patience = between(this.rng, ...TODDLER.coverSeconds)
    this.toddler.turn('cover')
  }
}

class LeadStage extends ToddlerStage {
  private travelled = findTravelled(this.toddler.body)
  private readonly interest = new Map<string, number>()
  private readonly tired = new Set<string>()
  private leader: string | null = null
  private bored = 0

  constructor(sim: Simulation, toddler: Toddler, rng: Rng) {
    super(sim, toddler, rng)
    sim.setPower(false)
    sim.ensureCharge(TODDLER.minimumBattery)
    toddler.settle(toddler.body, 'crawl')
    for (const player of sim.standing()) player.sheltered = Math.max(player.sheltered, TODDLER.lift.shelter)
  }

  protected follow(dt: number) {
    const { toddler } = this
    if (toddler.mood === 'sulk') this.sulk(dt)
    else this.wander(dt)
    const victim = toddler.within(toddler.mood === 'sulk' ? TODDLER.sulk.reach : TODDLER.reach)
    if (victim) toddler.lift(victim)
    this.progress = this.travelled / BED
    return this.travelled >= BED - ARRIVED
  }

  private wander(dt: number) {
    const { toddler } = this
    if (distance(toddler.body, placeAt(this.travelled)) > OFF_RAIL) this.travelled = findTravelled(toddler.body)
    if (!toddler.crawl(placeAt(this.travelled), TODDLER.speed.crawl, dt)) return
    const lit = toddler.seen().filter((player) => this.sim.isLit(player) && distance(player.body, toddler.body) < TODDLER.attention.range)
    const guide = this.chooseGuide(lit, dt)
    const pest = lit.find(({ id }) => this.tired.has(id) && this.interest.get(id)! > TODDLER.attention.annoyed)
    if (pest && !guide) return toddler.grab(pest)
    this.bored = guide ? 0 : this.bored + dt
    if (guide) this.go(findTravelled(guide.body) - TODDLER.attention.gap, TODDLER.speed.crawl, dt, guide.body)
    if (this.bored > TODDLER.boredSeconds) toddler.turn('sulk', 'sulk')
  }

  private chooseGuide(lit: readonly Player[], dt: number) {
    const { attention } = TODDLER
    const standing = this.sim.standing()
    for (const { id } of standing) {
      const share = this.interest.get(id) ?? 1
      const isLeading = id === this.leader
      const next = clamp(share + (isLeading ? -dt / (standing.length === 1 ? attention.alone : attention.together) : dt / attention.rest), 0, 1)
      this.interest.set(id, next)
      if (next === 0) this.tired.add(id)
      else if (next > attention.again) this.tired.delete(id)
    }
    const awake = lit.filter(({ id }) => !this.tired.has(id)).sort((a, b) => distance(a.body, this.toddler.body) - distance(b.body, this.toddler.body))
    const guide = awake.find(({ id }) => id === this.leader) ?? awake[0] ?? null
    this.leader = guide?.id ?? null
    return guide
  }

  private go(goal: number, speed: number, dt: number, facing?: Body) {
    const step = clamp(goal - this.travelled, -speed * dt, speed * dt)
    this.travelled = clamp(this.travelled + step, 0, BED)
    this.toddler.body = placeAt(this.travelled)
    this.toddler.face(facing ?? placeAt(this.travelled + Math.sign(step) * 2), dt)
  }

  private sulk(dt: number) {
    this.go(0, TODDLER.speed.back / 2, dt)
    if (this.toddler.since < TODDLER.sulk.seconds) return
    this.bored = 0
    this.tired.clear()
    this.interest.clear()
    this.sim.ensureCharge(TODDLER.minimumBattery)
    this.toddler.turn('crawl')
  }
}

abstract class BedStage extends ToddlerStage {
  protected abstract readonly calm: 'doze' | 'sleep'
  private patience: number = TODDLER.dozeSeconds[1]

  protected drowse(dt: number) {
    const { toddler } = this
    if (toddler.mood === 'stir' && toddler.since > TODDLER.stirSeconds) toddler.turn('look', 'look')
    else if (toddler.mood === 'look') this.search(dt, TODDLER.lookSeconds[0], () => toddler.turn(this.calm))
    else if (toddler.mood === this.calm && toddler.goBack(dt) && toddler.since > this.patience) {
      this.patience = between(this.rng, ...TODDLER.dozeSeconds)
      toddler.turn('stir', 'stir')
    }
  }

  hear(source: Body, radius: number) {
    super.hear(source, radius)
    if (radius >= TODDLER.loud && this.toddler.mood === this.calm && distance(source, this.toddler.body) < radius * 1.3) this.toddler.turn('stir', 'stir')
  }
}

class LullStage extends BedStage {
  protected readonly calm = 'doze'
  private lifted = false

  constructor(sim: Simulation, toddler: Toddler, rng: Rng) {
    super(sim, toddler, rng, shuffled(rng, BED_SPOTS).slice(0, bySize(TODDLER.boxes, sim)), bySize(TODDLER.boxSeconds.lull, sim))
    toddler.settle(TODDLER.bed, 'doze')
  }

  update(dt: number) {
    const isDone = super.update(dt)
    const isLifting = this.toddler.mood === 'lift'
    if (isLifting && !this.lifted) this.progress = Math.max(0, this.progress - TODDLER.setback)
    this.lifted = isLifting
    return isDone
  }

  protected follow(dt: number) {
    this.drowse(dt)
    const { playing } = this.boxes
    this.progress = clamp(this.progress + (playing > 0 ? playing ** 2 : -0.5) * (dt / bySize(TODDLER.sleepSeconds, this.sim)), 0, 1)
    return this.progress === 1
  }
}

class SneakStage extends BedStage {
  readonly opensExit = true
  protected readonly calm = 'sleep'

  constructor(sim: Simulation, toddler: Toddler, rng: Rng) {
    super(sim, toddler, rng)
    toddler.settle(TODDLER.bed, 'sleep')
  }

  protected follow(dt: number) {
    this.drowse(dt)
    return false
  }
}

export function startToddlerFight(sim: Simulation) {
  const { rng } = sim.objectives.setting()
  const toddler = new Toddler(sim)
  return new Finale(sim, 'toddler', [PlayStage, LeadStage, LullStage, SneakStage].map((Part) => () => {
    sim.giveSecondChances()
    return new Part(sim, toddler, rng)
  }))
}

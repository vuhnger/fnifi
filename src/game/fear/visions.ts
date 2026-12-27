import { bearing, distance } from '../../../shared/common/math.ts'
import { type Rng, between, pick, shuffled } from '../../../shared/common/rng.ts'
import { hasMet } from '../../../shared/game/nights.ts'
import { DRONE, EYE_STANDING, JUMP_HEIGHT, MOURNERS } from '../../../shared/game/rules.ts'
import type { DroneState } from '../../../shared/game/state.ts'
import { cellCenter, doorAt, isWalkable, nearestCell } from '../../../shared/map/grid.ts'
import { findPath } from '../../../shared/map/nav.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import { isWatched } from '../../../shared/oddities/mourners.ts'
import { type Pursuer, createPursuer, nextStep, strideTowards } from '../../../shared/oddities/pursuit.ts'
import type { OneShotName } from '../../audio/engine/synth.ts'
import { spotAround } from './dazed.ts'

export type Beholder = { body: Body; yaw: number; night: number; elapsed: number; isUneasy: boolean; hasDrone: boolean; world: World }
export type Apparition = Pursuer & { form: 'angel' | 'girl' | 'drone'; yaw: number; speed: number; state: DroneState; since: number; left: number; seenFor: number }
type Whisper = { name: OneShotName; height: number; gain: number; rate?: number }
export type Omen = ({ type: 'sound'; at: Body } & Whisper) | { type: 'vanish'; at: Body }
type Kind = Apparition['form'] | 'noise'
type Rhythm = { from: number; rest: [number, number] }

const rhythms: readonly Rhythm[] = [
  { from: 270, rest: [90, 150] },
  { from: 170, rest: [70, 120] },
  { from: 110, rest: [50, 95] },
  { from: 70, rest: [38, 75] },
  { from: 45, rest: [28, 60] },
]
const kinds: readonly Kind[] = ['angel', 'girl', 'drone', 'noise', 'noise']
const noises: readonly (Whisper & { away: [number, number] })[] = [
  { name: 'whisper', height: 1.6, gain: 1, away: [0.8, 1.2] },
  { name: 'longBreath', height: 1.6, gain: 0.7, away: [0.8, 1.2] },
  { name: 'giggle', height: 1, gain: 1, away: [3, 7] },
  { name: 'patter', height: 0, gain: 1, away: [3, 7] },
  { name: 'whimper', height: 0.8, gain: 0.9, away: [4, 8] },
  { name: 'hello', height: 1.6, gain: 1, away: [5, 9] },
  { name: 'musicBox', height: 0.3, gain: 0.8, away: [5, 9] },
  { name: 'scratching', height: 0.8, gain: 1, away: [2, 5] },
  { name: 'knock', height: 1.3, gain: 1, away: [3, 7] },
  { name: 'doorSlam', height: 1.2, gain: 0.8, away: [8, 14] },
]
const TRIES = 40
const FIRST_REST = 45
const BEHIND = 1
const LOST = 25
const ANGEL = { near: 5, far: 11, seconds: 45, scrape: { name: 'chairScrape', height: 0, gain: 0.7, rate: 0.55 } } as const
const GIRL = { near: 5, far: 11, seconds: 25, shy: 3.2, seen: 0.35 }
const FAKE_DRONE = { near: 14, far: 24, speed: 5.4, seconds: 25, radius: 0.3 }

const throughOpenDoors = ({ doorOpen }: World) => (door: number) => (doorOpen[door] ? 0 : Infinity)

export class Visions {
  apparition: Apparition | null = null
  private readonly rng: Rng
  private rest: number
  private deck: Kind[] = []
  private tries = 0
  private omens: Omen[] = []
  private readonly conjure: Record<Kind, (beholder: Beholder) => boolean> = {
    angel: (beholder) => this.stand('angel', ANGEL, beholder, ANGEL.scrape),
    girl: (beholder) => this.stand('girl', GIRL, beholder, { name: 'giggle', height: 1, gain: 0.9 }),
    drone: (beholder) => this.launch(beholder),
    noise: (beholder) => this.murmur(beholder),
  }
  private readonly behave: Record<Apparition['form'], (dt: number, apparition: Apparition, beholder: Beholder) => void> = {
    angel: (...moment) => this.creep(...moment),
    girl: (...moment) => this.stare(...moment),
    drone: (...moment) => this.fly(...moment),
  }

  constructor(rng: Rng) {
    this.rng = rng
    this.rest = between(rng, 0, FIRST_REST)
  }

  update(dt: number, beholder: Beholder): Omen[] {
    this.omens = []
    const { apparition } = this
    if (!apparition) {
      if (beholder.isUneasy) this.brood(dt, beholder)
    } else if (!beholder.isUneasy || (apparition.form === 'drone' && beholder.hasDrone)) this.dissolve(apparition)
    else {
      apparition.left -= dt
      apparition.since += dt
      this.behave[apparition.form](dt, apparition, beholder)
    }
    return this.omens
  }

  private brood(dt: number, beholder: Beholder) {
    const { from, rest } = rhythms[Math.min(beholder.night, rhythms.length) - 1]
    if (beholder.elapsed < from) return
    this.rest -= dt
    if (this.rest > 0) return
    if (this.deck.length === 0) this.deck = shuffled(this.rng, kinds.filter((kind) => kind !== 'drone' || hasMet(beholder.night, 'drone')))
    const isConjured = this.conjure[this.deck[0]](beholder)
    if (!isConjured && ++this.tries < TRIES) return
    this.tries = 0
    this.deck.shift()
    if (isConjured) this.rest = between(this.rng, ...rest)
  }

  private stand(form: 'angel' | 'girl', { near, far, seconds }: { near: number; far: number; seconds: number }, { body, yaw, world }: Beholder, sound: Whisper) {
    const spot = spotAround(body, between(this.rng, -Math.PI, Math.PI), between(this.rng, near, far))
    if (!isWalkable(spot) || doorAt(spot) >= 0 || !world.clear(body.floor, body, spot, EYE_STANDING) || isWatched(world, spot, { ...body, yaw })) return false
    this.appear(form, spot, body, seconds)
    this.sound(sound, spot)
    return true
  }

  private launch({ body, yaw, world, hasDrone }: Beholder) {
    const { x, z } = spotAround(body, between(this.rng, -Math.PI, Math.PI), between(this.rng, FAKE_DRONE.near, FAKE_DRONE.far))
    const cell = hasDrone ? -1 : nearestCell(body.floor, x, z)
    if (cell < 0) return false
    const spot = cellCenter(cell)
    if (isWatched(world, spot, { ...body, yaw })) return false
    if (!findPath(spot, body, { stairs: false, shutters: world.shutters, doorPenalty: throughOpenDoors(world) })) return false
    this.appear('drone', spot, body, FAKE_DRONE.seconds)
    return true
  }

  private murmur({ body, yaw }: Beholder) {
    const { away, ...noise } = pick(this.rng, noises)
    this.sound(noise, spotAround(body, yaw + Math.PI + between(this.rng, -BEHIND, BEHIND), between(this.rng, ...away)))
    return true
  }

  private appear(form: Apparition['form'], spot: Body, body: Body, seconds: number) {
    this.apparition = { ...createPursuer(spot), form, yaw: bearing(spot, body), speed: 0, state: 'hunt', since: 0, left: seconds, seenFor: 0 }
  }

  private sound(sound: Whisper, { floor, x, z }: Body) {
    this.omens.push({ type: 'sound', ...sound, at: { floor, x, z } })
  }

  private dissolve({ floor, x, z }: Body) {
    this.omens.push({ type: 'vanish', at: { floor, x, z } })
    this.apparition = null
  }

  private creep(dt: number, angel: Apparition, { body, yaw, world }: Beholder) {
    if (isWatched(world, angel, { ...body, yaw })) return void (angel.seenFor += dt)
    if (angel.left <= 0 || angel.floor !== body.floor || distance(angel, body) > LOST) return void (this.apparition = null)
    if (angel.seenFor > 0) this.sound(ANGEL.scrape, angel)
    angel.seenFor = 0
    const step = nextStep(angel, body, dt, throughOpenDoors(world))
    if (step) Object.assign(angel, strideTowards(world, angel, step, MOURNERS.speed * dt))
    angel.yaw = bearing(angel, body)
    if (distance(angel, body) > MOURNERS.reach) return
    this.sound(noises[0], angel)
    this.dissolve(angel)
  }

  private stare(dt: number, girl: Apparition, { body, yaw, world }: Beholder) {
    const isSeen = isWatched(world, girl, { ...body, yaw })
    girl.yaw = bearing(girl, body)
    if (isSeen) girl.seenFor += dt
    if (girl.floor === body.floor && distance(girl, body) < GIRL.shy) this.dissolve(girl)
    else if (isSeen || (girl.seenFor < GIRL.seen && girl.left > 0)) return
    else this.apparition = null
    if (girl.seenFor > 0) this.sound({ name: 'patter', height: 0, gain: 0.9 }, girl)
  }

  private fly(dt: number, drone: Apparition, { body, world }: Beholder) {
    if (drone.left <= 0 || drone.floor !== body.floor) return this.dissolve(drone)
    if (drone.state === 'dive') return this.dive(dt, drone, body, world)
    const isClose = distance(drone, body) < DRONE.diveFrom && world.clear(body.floor, drone, body, EYE_STANDING)
    if (drone.state === 'aim') {
      drone.yaw = bearing(drone, body)
      if (!isClose) this.enter(drone, 'hunt')
      else if (drone.since >= DRONE.aimSeconds) this.enter(drone, 'dive')
    } else if (isClose) this.enter(drone, 'aim')
    else {
      const step = nextStep(drone, body, dt, throughOpenDoors(world))
      if (!step) return this.dissolve(drone)
      drone.yaw = bearing(drone, step)
      drone.speed = FAKE_DRONE.speed
      Object.assign(drone, strideTowards(world, drone, step, drone.speed * dt))
    }
  }

  private enter(drone: Apparition, state: DroneState) {
    Object.assign(drone, { state, since: 0, speed: 0 })
  }

  private dive(dt: number, drone: Apparition, body: Body, world: World) {
    const stride = DRONE.diveSpeed * dt
    Object.assign(drone, { speed: DRONE.diveSpeed }, world.move(drone, Math.sin(drone.yaw) * stride, Math.cos(drone.yaw) * stride, FAKE_DRONE.radius, JUMP_HEIGHT))
    if (distance(drone, body) < DRONE.fuse || drone.since >= DRONE.diveSeconds) this.dissolve(drone)
  }
}

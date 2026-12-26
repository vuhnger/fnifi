import { doors } from '../../../shared/map/building.ts'
import { bearing, clamp, distance, wrapAngle } from '../../../shared/common/math.ts'
import { cellCenter, doorAt, isWalkable, nearestCell } from '../../../shared/map/grid.ts'
import { findPath } from '../../../shared/map/nav.ts'
import { between, pick, type Rng } from '../../../shared/common/rng.ts'
import { EYE_STANDING } from '../../../shared/game/rules.ts'
import type { GameEvent } from '../../../shared/game/state.ts'
import type { Body } from '../../../shared/map/world.ts'
import { type Dazed, isInSight, spotAround, yawThrough } from './dazed.ts'
import { Frenzy, type Vision } from './frenzy.ts'
import { followPath } from '../player/guide.ts'

export type Figure = {
  form: 'pantemann' | 'surgeon' | 'statue'
  act: 'step' | 'stare' | Vision['act']
  body: Body
  yaw: number
  speed: number
  left: number
  door: number | null
  cling: number
  haste: number
  hold: number | null
}
export type Noise = 'steps' | 'bell' | 'breath'
export type Happening =
  | { type: 'chase'; at: Body }
  | { type: 'door'; door: number; open: boolean }
  | { type: 'noise'; noise: Noise; from: Body; to: Body }
  | { type: 'scream'; at: Body; height: number }
  | { type: 'vanish'; at: Body }
type Kind = 'runner' | 'visitor' | 'statue' | 'noise' | 'outburst'
type Flight = Pick<Extract<GameEvent, { type: 'throw' }>, 'floor' | 'x' | 'z' | 'toX' | 'toZ' | 'seconds'> & { age: number }

const order: readonly Kind[] = ['runner', 'outburst', 'statue', 'noise', 'visitor', 'outburst']
const noises: readonly Noise[] = ['steps', 'steps', 'bell', 'breath']
const TRIES = 40
const FIRST_REST = 3
const REST: [number, number] = [1.2, 3.5]
const FADE_SECONDS = 15
const LAST_SECONDS = 4
const ARMS_LENGTH = 1.15
const HIT_RADIUS = 0.75
const BODY_RADIUS = 0.3
const RUNNER = { near: 9, far: 18, seconds: 16, longest: 30, repath: 0.6 }
const VISITOR = { near: 3.5, far: 14, behind: 0.7, ahead: 1, pace: 1.3, stare: [1.6, 3.2] as [number, number], surgeonChance: 0.25, chargeChance: 0.55 }
const STATUE = { near: 2.6, far: 5.5, spread: 0.9, seconds: 12, seen: 0.35 }

export class Delusions {
  figure: Figure | null = null
  private readonly rng: Rng
  private readonly frenzy = new Frenzy()
  private rest = FIRST_REST
  private turn = 0
  private tries = 0
  private path: Body[] = []
  private untilPath = 0
  private seenFor = 0
  private flight: Flight | null = null
  private happenings: Happening[] = []

  constructor(rng: Rng) {
    this.rng = rng
  }

  watchThrow({ floor, x, z, toX, toZ, seconds }: Omit<Flight, 'age'>) {
    this.flight = { floor, x, z, toX, toZ, seconds, age: 0 }
  }

  update(dt: number, dazed: Dazed): Happening[] {
    this.happenings = []
    if (dazed.concussed <= 0) this.wake()
    else if (this.figure) this.live(dt, this.figure, dazed)
    else if (dazed.concussed > LAST_SECONDS) this.imagine(dt, dazed)
    this.fly(dt)
    return this.happenings
  }

  private imagine(dt: number, dazed: Dazed) {
    if (this.frenzy.isRaging) return this.rage(dt, dazed)
    this.rest -= dt
    if (this.rest <= 0) this.conceive(dazed)
  }

  private rage(dt: number, dazed: Dazed) {
    const vision = this.frenzy.next(dt, dazed)
    if (!vision || (vision.act === 'charge' && !this.charge(vision.body, dazed))) return
    this.appear({ form: 'pantemann', yaw: bearing(vision.body, dazed.body), ...vision })
    this.happenings.push({ type: 'scream', at: vision.body, height: Math.max(0, vision.cling ?? 0) })
  }

  private outburst() {
    this.frenzy.start()
    return true
  }

  private wake() {
    if (this.figure) this.dissolve(this.figure)
    this.frenzy.stop()
    this.rest = FIRST_REST
    this.turn = 0
    this.tries = 0
  }

  private fly(dt: number) {
    const { flight, figure } = this
    if (!flight) return
    flight.age += dt
    const share = Math.min(1, flight.age / flight.seconds)
    const spot = { x: flight.x + (flight.toX - flight.x) * share, z: flight.z + (flight.toZ - flight.z) * share }
    if (figure?.body.floor === flight.floor && distance(figure.body, spot) < HIT_RADIUS) this.dissolve(figure)
    if (share === 1) this.flight = null
  }

  private dissolve({ body, door }: Figure) {
    this.happenings.push({ type: 'vanish', at: body })
    if (door !== null) this.happenings.push({ type: 'door', door, open: false })
    this.figure = null
  }

  private conceive(dazed: Dazed) {
    const isConceived = this[order[this.turn]](dazed)
    if (!isConceived && ++this.tries < TRIES) return
    this.tries = 0
    this.turn = (this.turn + 1) % order.length
    if (isConceived) this.rest = between(this.rng, ...REST) / clamp(dazed.concussed / FADE_SECONDS, 0.3, 1)
  }

  private appear(figure: Pick<Figure, 'form' | 'act' | 'body' | 'yaw'> & Partial<Figure>) {
    this.figure = { speed: 0, left: 0, door: null, cling: -1, haste: 1, hold: null, ...figure }
    this.seenFor = 0
  }

  private runner(dazed: Dazed) {
    const { body } = dazed
    const cell = nearestCell(body.floor, ...this.around(body))
    if (cell < 0) return false
    const spot = cellCenter(cell)
    if (distance(spot, body) < RUNNER.near || isInSight(dazed, spot) || !this.charge(spot, dazed)) return false
    this.appear({ form: 'pantemann', act: 'charge', body: spot, yaw: bearing(spot, body), left: RUNNER.seconds })
    return true
  }

  private around(body: Body): [number, number] {
    const { x, z } = spotAround(body, between(this.rng, -Math.PI, Math.PI), between(this.rng, RUNNER.near, RUNNER.far))
    return [x, z]
  }

  private charge(from: Body, dazed: Dazed) {
    if (!this.plan(from, dazed) || followPath(from, this.path).distance > RUNNER.longest) return false
    this.happenings.push({ type: 'chase', at: from })
    return true
  }

  private plan(from: Body, { body, world }: Dazed) {
    const open = this.figure?.door
    this.path = findPath(from, body, { stairs: false, shutters: world.shutters, doorPenalty: (door) => (world.doorOpen[door] || door === open ? 0 : Infinity) }) ?? []
    this.untilPath = RUNNER.repath
    return this.path.length > 0
  }

  private visitor(dazed: Dazed) {
    const { body, world, canImagineSurgeon } = dazed
    const door = pick(this.rng, doors)
    const away = distance(door, body)
    if (door.floor !== body.floor || door.kind === 'lift' || away < VISITOR.near || away > VISITOR.far || world.doorOpen[door.id] || world.doorLocked[door.id]) return false
    const across = yawThrough(door, body)
    const inside = spotAround(door, across, -VISITOR.behind)
    const outside = spotAround(door, across, VISITOR.ahead)
    if (!isWalkable(inside) || !isWalkable(outside) || !world.clear(body.floor, body, outside, EYE_STANDING)) return false
    const isSurgeon = canImagineSurgeon && this.rng() < VISITOR.surgeonChance
    this.appear({ form: isSurgeon ? 'surgeon' : 'pantemann', act: 'step', body: inside, yaw: across, speed: VISITOR.pace, left: (VISITOR.behind + VISITOR.ahead) / VISITOR.pace, door: door.id })
    this.happenings.push({ type: 'door', door: door.id, open: true })
    return true
  }

  private statue(dazed: Dazed) {
    const { body, yaw, world } = dazed
    const spot = spotAround(body, yaw + Math.PI + between(this.rng, -STATUE.spread, STATUE.spread), between(this.rng, STATUE.near, STATUE.far))
    if (!isWalkable(spot) || doorAt(spot) >= 0 || !world.clear(body.floor, body, spot, EYE_STANDING)) return false
    this.appear({ form: 'statue', act: 'stare', body: spot, yaw: bearing(spot, body), left: STATUE.seconds })
    return true
  }

  private noise({ body, yaw }: Dazed) {
    const angle = yaw + Math.PI + between(this.rng, -0.8, 0.8)
    const noise = pick(this.rng, noises)
    this.happenings.push({ type: 'noise', noise, from: spotAround(body, angle, noise === 'breath' ? 1 : 9), to: spotAround(body, angle, 1.5) })
    return true
  }

  private live(dt: number, figure: Figure, dazed: Dazed) {
    figure.left -= dt
    if (figure.form === 'statue') return this.haunt(dt, figure, dazed)
    this.advance(dt, figure, dazed)
    if (this.figure && (figure.body.floor !== dazed.body.floor || (figure.cling < 0 && distance(figure.body, dazed.body) < ARMS_LENGTH))) this.dissolve(figure)
  }

  private advance(dt: number, figure: Figure, dazed: Dazed) {
    if (figure.act === 'charge') return this.run(dt, figure, dazed)
    if (figure.act === 'loom') return this.loom(dt, figure, dazed)
    if (figure.act === 'step') figure.body = spotAround(figure.body, figure.yaw, figure.speed * dt)
    else figure.yaw = bearing(figure.body, dazed.body)
    if (figure.left <= 0) this.proceed(figure, dazed)
  }

  private loom(dt: number, figure: Figure, { body }: Dazed) {
    if (figure.left <= 0) return this.dissolve(figure)
    const isAbove = distance(figure.body, body) < figure.speed * dt
    const spot = figure.hold === null ? spotAround(figure.body, figure.yaw, isAbove ? 0 : figure.speed * dt) : spotAround(body, bearing(body, figure.body), figure.hold)
    if (isWalkable(spot)) figure.body = spot
    if (!isAbove) figure.yaw = bearing(figure.body, body)
  }

  private proceed(figure: Figure, dazed: Dazed) {
    if (figure.act === 'step') return void Object.assign(figure, { act: 'stare', speed: 0, left: between(this.rng, ...VISITOR.stare) })
    if (figure.form === 'surgeon' || this.rng() >= VISITOR.chargeChance || !this.charge(figure.body, dazed)) return this.dissolve(figure)
    Object.assign(figure, { act: 'charge', left: RUNNER.seconds })
  }

  private run(dt: number, figure: Figure, dazed: Dazed) {
    this.untilPath -= dt
    if (figure.left <= 0 || (this.untilPath <= 0 && !this.plan(figure.body, dazed))) return this.dissolve(figure)
    const heading = bearing(figure.body, followPath(figure.body, this.path).ahead)
    const stride = dazed.pace * figure.haste * dt
    const moved = dazed.world.move(figure.body, Math.sin(heading) * stride, Math.cos(heading) * stride, BODY_RADIUS)
    figure.speed = dt > 0 ? distance(moved, figure.body) / dt : 0
    figure.yaw += wrapAngle(heading - figure.yaw) * Math.min(1, dt * 9)
    figure.body = moved
  }

  private haunt(dt: number, figure: Figure, dazed: Dazed) {
    const isSeen = isInSight(dazed, figure.body)
    if (isSeen) this.seenFor += dt
    else if (figure.left <= 0 || this.seenFor > STATUE.seen || figure.body.floor !== dazed.body.floor) this.figure = null
  }
}

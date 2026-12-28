import { type Door, type Floor, EXIT, descents, doors, isSolid, isUnderground, isUndergroundRoom, rooms, thresholdAbove } from '../map/building.ts'
import { type Point, bearing, clamp, closest, distance, wrapAngle } from '../common/math.ts'
import { isInLift } from '../objects/lift.ts'
import { type PathCost, doorAt, isWalkable, nearestWalkable, walkableLine } from '../map/grid.ts'
import { findEntry, isOpenOn, createRegion } from '../map/nav.ts'
import { findWay } from '../map/aisles.ts'
import { type Rng, between, pick } from '../common/rng.ts'
import { CAVA, EYE_CROUCHED, EYE_STANDING, JUMP_HEIGHT, MUFFLED, STALK } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { findDoorstep } from '../player/hiding.ts'
import { BLISS, BLISS_DOOR, DOORSTEP, isInBliss } from '../map/bliss.ts'
import { TELETYPE_FRONT, isInReplica } from '../map/terminals.ts'
import { GATE_FRONT, isInSpace } from '../map/universe.ts'
import { type Body, canRide, gap } from '../map/world.ts'

export const FOOT = { radius: 0.27, turn: 9 }
const BIKE = { radius: 0.3, turn: 2.8 }
export const MOUNT_SECONDS = 0.7
export const WATCH_RANGE = 45
export const LOOK_AHEAD = 9
const WARP_DISTANCE = 9.5
const WARP_SAMPLES = 40
const FLOOR_COST = 25
const CLOSE_ENOUGH = { open: 0.5, narrow: 0.15 }

export const travelCost = (a: Body, b: Body) => distance(a, b) + (a.floor === b.floor ? 0 : FLOOR_COST)
export const destinations = rooms.filter((room) => !isSolid(room) && room.kind !== 'lift' && room !== BLISS && !isUndergroundRoom(room))

export abstract class Walker {
  body: Body = { ...EXIT }
  yaw = 0
  speed = 0
  riding = false
  drag = 1
  lastEntrance: number | null = null
  protected wounds = 0
  protected path: Body[] = []
  protected step = 0
  protected goal: Body | null = null
  protected doorTimer = 0
  protected stuck = 0
  protected repathIn = 0
  protected readonly sim: Simulation
  protected readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  protected abstract get rushing(): boolean

  protected get doorSeconds(): number {
    return this.rushing ? 0.8 : 1.3
  }

  protected considerRiding() {}

  cripple() {
    this.wounds = Math.min(CAVA.wounds, this.wounds + 1)
  }

  private get limp() {
    return 1 - this.wounds * CAVA.slowdown
  }

  protected paced(speed: number) {
    return speed * this.drag * this.limp * this.sim.universe.pace
  }

  protected dismount() {}

  protected present() {
    return [...this.sim.players.values()].filter((player) => player.status !== 'dead')
  }

  protected findNearestPlayer(point: Body) {
    return closest(this.sim.standing(), ({ body }) => travelCost(body, point))
  }

  protected hideout(ideal: number, otherFloor = 20): Body | null {
    const reachable = createRegion(this.body, this.passage(0))
    const players = this.present()
    let best: { point: Body | null; score: number } = { point: null, score: Infinity }
    for (let sample = 0; sample < WARP_SAMPLES; sample++) {
      const point = this.randomSpot()
      if (!this.isOpen(point) || !isWalkable(point) || doorAt(point) >= 0 || !reachable(point)) continue
      if (players.some((player) => distance(player.body, point) < WARP_DISTANCE || this.watching(player, point))) continue
      const nearest = this.findNearestPlayer(point)
      if (!nearest) return null
      const ahead = Math.cos(bearing(nearest.body, point) - nearest.yaw)
      const score = Math.abs(distance(nearest.body, point) - ideal) + (nearest.body.floor === point.floor ? 0 : otherFloor) - ahead * 8
      if (score < best.score) best = { point, score }
    }
    return best.point
  }

  protected playerDistance(from: Body) {
    let nearest = Infinity
    const standing = this.sim.standing()
    for (const { body } of standing.length > 0 ? standing : this.present()) nearest = Math.min(nearest, travelCost(body, from))
    return nearest
  }

  protected isOpen(point: Body) {
    return isOpenOn(this.sim.night, point) || this.sim.office.isOpenAt(point)
  }

  protected pickPoint(room: (typeof rooms)[number]): Body {
    const area = pick(this.rng, room.rects)
    return {
      floor: room.floor,
      x: between(this.rng, area.x0 + 0.8, Math.max(area.x0 + 0.8, area.x1 - 0.8)),
      z: between(this.rng, area.z0 + 0.8, Math.max(area.z0 + 0.8, area.z1 - 0.8)),
    }
  }

  protected randomSpot() {
    return this.pickPoint(pick(this.rng, destinations))
  }

  protected openSpots(count: number) {
    return Array.from({ length: count }, () => this.randomSpot()).filter((spot) => this.isOpen(spot))
  }

  protected runAway() {
    const away = (spot: Body) => this.playerDistance(spot) - gap(spot, this.body)
    return this.openSpots(STALK.samples).sort((a, b) => away(b) - away(a)).slice(0, STALK.routes).some((spot) => this.stroll(spot) && this.leadsAway())
  }

  private leadsAway() {
    const before = this.playerDistance(this.body)
    return this.path.slice(0, LOOK_AHEAD).every((node) => this.playerDistance(node) > before - 0.5)
  }

  protected blurred({ floor, x, z }: Body, blur: number): Body {
    return { floor, x: x + between(this.rng, -blur, blur), z: z + between(this.rng, -blur, blur) }
  }

  protected isRepathDue(dt: number, seconds: number) {
    this.repathIn -= dt
    if (this.repathIn > 0) return false
    this.repathIn = seconds
    return true
  }

  protected travel(goal: Body) {
    this.goal = isInBliss(goal) ? DOORSTEP : isInSpace(goal) ? GATE_FRONT : isInReplica(goal) ? TELETYPE_FRONT : isUnderground(goal) ? thresholdAbove(goal) : { ...goal }
    const path = findWay(this.body, this.goal, this.passage(3)) ?? []
    const isAlreadyClimbing = path.length > 1 && path[1].floor !== path[0].floor && findEntry(this.body) !== this.body
    this.path = isAlreadyClimbing ? path.slice(1) : path
    this.step = 0
    this.considerRiding()
    return this.path.length > 0
  }

  protected stroll(point: Body) {
    return this.travel(nearestWalkable(point))
  }

  protected passage(closed: number): PathCost {
    const { world: { doorLocked, doorOpen, shutters }, lift, powered } = this.sim
    return { doorPenalty: (door) => (doorLocked[door] || door === BLISS_DOOR.id || descents.includes(door) ? Infinity : doorOpen[door] ? 0 : closed), shutters, lift: powered ? lift.view().floor : undefined }
  }

  reroute() {
    if (this.goal) this.travel(this.goal)
  }

  protected watching(player: Player, body: Body) {
    return gap(player.body, body) < WATCH_RANGE && this.sim.world.clear(body.floor, player.body, body, EYE_STANDING)
  }

  isUnseenAt(spot: Body, players: readonly Player[]) {
    return !players.some((player) => this.watching(player, spot))
  }

  protected hasClearLine(body: Body, range: number) {
    return gap(body, this.body) < range && this.sim.world.clear(this.body.floor, this.body, body, EYE_STANDING)
  }

  protected hasView({ body, crouched }: Player) {
    return this.sim.world.clear(this.body.floor, this.body, body, crouched ? EYE_CROUCHED : EYE_STANDING)
  }

  protected loudness(source: Body, radius: number) {
    return source.floor !== this.body.floor || this.sim.world.canTouch(this.body, source) ? radius : radius * MUFFLED
  }

  protected canTouch(player: Player) {
    return this.sim.world.canTouch(this.body, findDoorstep(player))
  }

  protected face(point: Point, dt: number, rate: number) {
    const error = wrapAngle(bearing(this.body, point) - this.yaw)
    this.yaw = wrapAngle(this.yaw + clamp(error, -rate * dt, rate * dt))
    return error
  }

  private isPast(spot: Body) {
    return gap(spot, this.body) < (isWalkable(spot) ? CLOSE_ENOUGH.open : CLOSE_ENOUGH.narrow)
  }

  protected follow(dt: number, speed: number): boolean {
    if (this.doorTimer < 0) {
      this.doorTimer = Math.min(0, this.doorTimer + dt)
      return false
    }
    while (this.step < this.path.length && this.isPast(this.path[this.step])) this.step++
    if (this.step >= this.path.length) return true
    let aim = this.step
    for (let ahead = this.step; ahead < Math.min(this.path.length, this.step + LOOK_AHEAD); ahead++) {
      if (this.path[ahead].floor !== this.body.floor || !walkableLine(this.body.floor, this.body, this.path[ahead])) break
      aim = ahead
    }
    let nearest = this.step
    for (let ahead = this.step; ahead <= aim; ahead++) if (gap(this.path[ahead], this.body) < gap(this.path[nearest], this.body)) nearest = ahead
    this.step = nearest
    const next = this.path[aim]
    if (this.riding && (next.floor !== this.body.floor || !canRide(next) || !isWalkable(next))) {
      this.dismount()
      this.doorTimer = -MOUNT_SECONDS * 0.6
      return false
    }
    if (next.floor !== this.body.floor && isInLift(this.body)) {
      this.callLift(next.floor)
      return false
    }
    if (this.blockedByDoor(dt, next)) return false
    const heading = bearing(this.body, next)
    const { radius, turn } = this.riding ? BIKE : FOOT
    const error = this.face(next, dt, turn)
    const pace = this.paced(speed) * (this.riding ? Math.max(0.2, Math.cos(Math.min(1.5, Math.abs(error)))) : 1)
    const angle = this.riding && Math.abs(error) < 0.6 ? this.yaw : heading
    const stride = Math.min(pace * dt, distance(next, this.body) + 0.05)
    const moved = this.moved(angle, stride, radius)
    const progress = distance(moved, this.body)
    this.body = moved
    this.speed = progress / dt
    this.unstick(dt, progress < stride * 0.25, next)
    return false
  }

  protected moveCloser(dt: number, speed: number, goal: Body) {
    if (goal.floor !== this.body.floor || isWalkable(goal) || isInSpace(goal)) return
    this.dismount()
    this.yaw = bearing(this.body, goal)
    const stride = speed * this.limp * dt
    const body = this.sim.world.move(this.body, Math.sin(this.yaw) * stride, Math.cos(this.yaw) * stride, FOOT.radius, JUMP_HEIGHT)
    if (isInBliss(body) || this.sim.world.barred(this.body, body)) return
    this.speed = distance(body, this.body) / dt
    this.body = body
  }

  protected moved(angle: number, stride: number, radius: number): Body {
    const body = this.sim.world.move(this.body, Math.sin(angle) * stride, Math.cos(angle) * stride, radius)
    return isInBliss(body) ? this.body : body
  }

  private callLift(floor: Floor) {
    this.speed = 0
    if (!this.sim.lift.send(floor)) this.path = []
  }

  private blockedByDoor(dt: number, next: Body) {
    return this.waitsAt(dt, doors.find((entry) => {
      if (entry.floor !== this.body.floor || this.sim.world.doorOpen[entry.id]) return false
      const near = distance(entry, this.body) < (this.riding ? 1.5 : 1.1)
      const facing = (entry.x - this.body.x) * (next.x - this.body.x) + (entry.z - this.body.z) * (next.z - this.body.z) > 0
      return near && facing && this.path.slice(this.step, this.step + 6).some((node) => distance(node, entry) < 0.6)
    }))
  }

  protected waitsAt(dt: number, door: Door | undefined) {
    if (!door) {
      this.doorTimer = 0
      return false
    }
    if (door.kind === 'lift') {
      this.callLift(this.body.floor)
      return true
    }
    this.doorTimer += dt
    if (this.doorTimer > this.doorSeconds) {
      this.doorTimer = 0
      this.sim.setDoor(door.id, true, this.rushing)
    }
    return true
  }

  private unstick(dt: number, blocked: boolean, next: Body) {
    this.stuck = blocked ? this.stuck + dt : Math.max(0, this.stuck - dt * 2)
    if (this.stuck < 0.8) return
    this.dismount()
    if (this.stuck < 2) return
    this.stuck = 0
    if (this.sim.world.barred(this.body, next)) this.path = []
    else this.body = { ...next }
  }
}

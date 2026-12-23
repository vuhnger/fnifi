import { type Floor, EXIT, doors, rooms } from './building.ts'
import { type PathCost, doorAt, findPath, isWalkable, regionFrom, walkableLine } from './nav.ts'
import { type Rng, between, pick } from './rng.ts'
import { EYE_STANDING } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import { type Body, canRide } from './world.ts'

const FOOT = { radius: 0.27, turn: 9 }
const BIKE = { radius: 0.3, turn: 2.8 }
export const MOUNT_SECONDS = 0.7
export const WATCH_RANGE = 45
const WARP_DISTANCE = 9.5
const WARP_SAMPLES = 40

export const gap = (a: Body, b: Body) => (a.floor === b.floor ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity)
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const flat = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.z - b.z)
export const destinations = rooms.filter((room) => !['stairs', 'shaft', 'void'].includes(room.kind))

export abstract class Walker {
  body: Body = { ...EXIT }
  yaw = 0
  speed = 0
  riding = false
  protected path: Body[] = []
  protected step = 0
  protected goal: Body | null = null
  protected doorTimer = 0
  protected stuck = 0
  protected readonly sim: Simulation
  protected readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  protected abstract get rushing(): boolean

  protected considerRiding() {}

  protected dismount() {}

  protected present() {
    return [...this.sim.players.values()].filter((player) => player.status !== 'dead')
  }

  protected nearestTo(point: Body) {
    const standing = this.sim.standing()
    const cost = (player: Player) => flat(player.body, point) + (player.body.floor === point.floor ? 0 : 25)
    return standing.reduce<Player | null>((best, player) => (best && cost(best) <= cost(player) ? best : player), null)
  }

  protected hideout(ideal: number): Body | null {
    const reachable = regionFrom(this.body, this.passage(0))
    const players = this.present()
    let best: { point: Body; score: number } | null = null
    for (let sample = 0; sample < WARP_SAMPLES; sample++) {
      const point = this.pointIn(pick(this.rng, destinations))
      if (!this.allowed(point.floor, point.x) || !isWalkable(point) || doorAt(point) >= 0 || !reachable(point)) continue
      if (players.some((player) => flat(player.body, point) < WARP_DISTANCE || this.watching(player, point))) continue
      const nearest = this.nearestTo(point)
      if (!nearest) return null
      const ahead = Math.cos(Math.atan2(point.x - nearest.body.x, point.z - nearest.body.z) - nearest.yaw)
      const score = Math.abs(flat(nearest.body, point) - ideal) + (nearest.body.floor === point.floor ? 0 : 20) - ahead * 8
      if (!best || score < best.score) best = { point, score }
    }
    return best?.point ?? null
  }

  protected playerDistance(from: Body) {
    let nearest = Infinity
    const standing = this.sim.standing()
    for (const player of standing.length > 0 ? standing : this.present()) {
      nearest = Math.min(nearest, Math.hypot(player.body.x - from.x, player.body.z - from.z) + (player.body.floor === from.floor ? 0 : 25))
    }
    return nearest
  }

  protected allowed(floor: Floor, x: number) {
    return floor === 0 || x >= 0 || this.sim.night >= 2
  }

  protected pointIn(room: (typeof rooms)[number]): Body {
    const area = pick(this.rng, room.rects)
    return {
      floor: room.floor,
      x: between(this.rng, area.x0 + 0.8, Math.max(area.x0 + 0.8, area.x1 - 0.8)),
      z: between(this.rng, area.z0 + 0.8, Math.max(area.z0 + 0.8, area.z1 - 0.8)),
    }
  }

  protected travel(goal: Body) {
    this.goal = { ...goal }
    this.path = findPath(this.body, goal, this.passage(3)) ?? []
    this.step = 0
    this.considerRiding()
  }

  protected passage(closed: number): PathCost {
    const { doorLocked, doorOpen, shutters } = this.sim.world
    return { doorPenalty: (door) => (doorLocked[door] ? Infinity : doorOpen[door] ? 0 : closed), shutters }
  }

  reroute() {
    if (this.goal) this.travel(this.goal)
  }

  protected watching(player: Player, body: Body) {
    return gap(player.body, body) < WATCH_RANGE && this.sim.world.clear(body.floor, player.body, body, EYE_STANDING)
  }

  protected follow(dt: number, speed: number): boolean {
    if (this.doorTimer < 0) {
      this.doorTimer = Math.min(0, this.doorTimer + dt)
      return false
    }
    while (this.step < this.path.length && gap(this.path[this.step], this.body) < 0.5) this.step++
    if (this.step >= this.path.length) return true
    let aim = this.step
    for (let ahead = this.step; ahead < Math.min(this.path.length, this.step + 9); ahead++) {
      if (this.path[ahead].floor !== this.body.floor || !walkableLine(this.body.floor, this.body, this.path[ahead])) break
      aim = ahead
    }
    let nearest = this.step
    for (let ahead = this.step; ahead <= aim; ahead++) if (gap(this.path[ahead], this.body) < gap(this.path[nearest], this.body)) nearest = ahead
    this.step = nearest
    const next = this.path[aim]
    if (this.riding && (next.floor !== this.body.floor || !canRide(next))) {
      this.dismount()
      this.doorTimer = -MOUNT_SECONDS * 0.6
      return false
    }
    if (this.blockedByDoor(dt, next)) return false
    const heading = Math.atan2(next.x - this.body.x, next.z - this.body.z)
    const error = wrap(heading - this.yaw)
    const { radius, turn } = this.riding ? BIKE : FOOT
    this.yaw = wrap(this.yaw + Math.max(-turn * dt, Math.min(turn * dt, error)))
    const pace = speed * (this.riding ? Math.max(0.2, Math.cos(Math.min(1.5, Math.abs(error)))) : 1)
    const angle = this.riding && Math.abs(error) < 0.6 ? this.yaw : heading
    const distance = Math.min(pace * dt, Math.hypot(next.x - this.body.x, next.z - this.body.z) + 0.05)
    const moved = this.sim.world.move(this.body, Math.sin(angle) * distance, Math.cos(angle) * distance, radius)
    const progress = Math.hypot(moved.x - this.body.x, moved.z - this.body.z)
    this.body = moved
    this.speed = progress / dt
    this.unstick(dt, progress < distance * 0.25, next)
    return false
  }

  private blockedByDoor(dt: number, next: Body) {
    const door = doors.find((entry) => {
      if (entry.floor !== this.body.floor || this.sim.world.doorOpen[entry.id]) return false
      const near = Math.hypot(entry.x - this.body.x, entry.z - this.body.z) < (this.riding ? 1.5 : 1.1)
      const facing = (entry.x - this.body.x) * (next.x - this.body.x) + (entry.z - this.body.z) * (next.z - this.body.z) > 0
      return near && facing && this.path.slice(this.step, this.step + 6).some((node) => Math.hypot(node.x - entry.x, node.z - entry.z) < 0.6)
    })
    if (!door) {
      this.doorTimer = 0
      return false
    }
    this.doorTimer += dt
    if (this.doorTimer > (this.rushing ? 0.8 : 1.3)) {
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

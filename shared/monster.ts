import { type Floor, EXIT, doors, roomAt, rooms } from './building.ts'
import { lockers } from './furniture.ts'
import { findPath, walkableLine } from './nav.ts'
import { type Rng, between, pick } from './rng.ts'
import { type NightRules, EYE_CROUCHED, EYE_STANDING, isBottle } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import type { BikeView, MonsterState, MonsterView } from './state.ts'
import { type Body, canRide } from './world.ts'

const FOOT = { radius: 0.27, turn: 9 }
const BIKE = { radius: 0.3, turn: 2.8 }
const MOUNT_SECONDS = 0.7
const STUN_SECONDS = 3
const CATCH = { foot: 0.95, bike: 1.15 }
const HEARING_THROUGH_FLOOR = 0.45
const OFFSCREEN_BIKE_SECONDS = 7

const gap = (a: Body, b: Body) => (a.floor === b.floor ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity)
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const destinations = rooms.filter((room) => !['stairs', 'shaft', 'void'].includes(room.kind))

export class Monster {
  body: Body = { ...EXIT }
  yaw = 0
  speed = 0
  riding = false
  state: MonsterState = 'absent'
  bike: BikeView = { ...EXIT, yaw: 0 }
  target: string | null = null
  menace = 0

  private path: Body[] = []
  private step = 0
  private goal: Body | null = null
  private pause = 0
  private stateTime = 0
  private repath = 0
  private unseen = 0
  private lastSeen: Body | null = null
  private doorTimer = 0
  private stuck = 0
  private bikeLost = 0
  private knownLocker: number | null = null
  private searchLeft = 0
  private visited = new Set<number>()
  private muttering = 8
  private fury = 0
  private readonly awareness = new Map<string, number>()
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  private get rules(): NightRules {
    return this.sim.rules
  }

  view(): MonsterView {
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, riding: this.riding, target: this.target }
  }

  arrive() {
    this.body = { floor: EXIT.floor, x: EXIT.x, z: EXIT.z + 1 }
    this.yaw = 0
    this.riding = true
    this.bike = { ...this.body, yaw: 0 }
    this.enter('patrol')
    this.sim.emit({ type: 'arrival' })
  }

  reset() {
    this.enter('absent')
    this.body = { ...EXIT }
    this.bike = { ...EXIT, yaw: 0 }
    this.riding = false
    this.speed = 0
    this.target = null
    this.menace = 0
    this.fury = 0
    this.stuck = 0
    this.lastSeen = null
    this.knownLocker = null
    this.awareness.clear()
  }

  place(body: Body, riding: boolean) {
    this.body = { ...body }
    this.riding = riding
    this.bike = { ...body, yaw: this.yaw }
    this.enter('patrol')
  }

  private enter(state: MonsterState) {
    this.state = state
    this.stateTime = 0
    this.path = []
    this.step = 0
    this.goal = null
    this.pause = 0
    this.repath = 0
    this.doorTimer = 0
  }

  hear(source: Body, radius: number) {
    if (this.state === 'absent' || this.state === 'chase' || this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat') return
    const distance = Math.hypot(source.x - this.body.x, source.z - this.body.z)
    const reach = radius * this.rules.hearing * (source.floor === this.body.floor ? 1 : HEARING_THROUGH_FLOOR)
    if (distance > reach) return
    if (this.state === 'investigate' && this.goal && gap(this.goal, source) < 4) return
    this.enter('investigate')
    const blur = distance * 0.12
    this.travel({ floor: source.floor, x: source.x + between(this.rng, -blur, blur), z: source.z + between(this.rng, -blur, blur) })
    this.sim.emit({ type: 'voice', line: 'hear' })
  }

  stun() {
    if (this.state === 'absent') return
    this.dismount()
    this.enter('stunned')
    this.fury = 6
    this.sim.emit({ type: 'voice', line: 'rage' })
  }

  alert(player: Player) {
    if (this.state === 'absent' || this.state === 'attack' || this.state === 'stunned') return
    this.chase(player)
  }

  sawHide(player: Player, locker: number) {
    if (this.state === 'chase' && this.target === player.id && this.unseen < 0.8) this.knownLocker = locker
  }

  retreat() {
    this.enter('retreat')
    this.target = null
    this.awareness.clear()
    const far = destinations.filter((room) => this.allowed(room.floor, room.rects[0].x0 + 1)).map((room) => this.pointIn(room))
    far.sort((a, b) => this.playerDistance(b) - this.playerDistance(a))
    this.travel(far[Math.floor(this.rng() * 4)])
  }

  update(dt: number) {
    this.speed = 0
    if (this.state === 'absent') return
    this.stateTime += dt
    this.fury = Math.max(0, this.fury - dt)
    this.mutter(dt)
    this.perceive(dt)
    this.recoverBike(dt)
    this.track(dt)
    this.think(dt)
    if (this.riding) this.bike = { ...this.body, yaw: this.yaw }
    this.touch()
  }

  private mutter(dt: number) {
    this.muttering -= dt
    if (this.muttering > 0 || !['patrol', 'idle', 'search'].includes(this.state)) return
    this.muttering = between(this.rng, 9, 20)
    this.sim.emit({ type: 'voice', line: 'mutter' })
  }

  private playerDistance(from: Body) {
    let nearest = Infinity
    for (const player of this.sim.standing()) {
      nearest = Math.min(nearest, Math.hypot(player.body.x - from.x, player.body.z - from.z) + (player.body.floor === from.floor ? 0 : 25))
    }
    return nearest
  }

  private track(dt: number) {
    const distance = this.playerDistance(this.body)
    const pressure = this.state === 'chase' ? 0.05 : distance < 14 ? 0.025 : distance > 30 ? -0.03 : -0.012
    this.menace = Math.max(0, Math.min(1, this.menace + pressure * dt))
  }

  sees(player: Player): boolean {
    if (player.status !== 'active') return false
    const distance = gap(this.body, player.body)
    const lit = player.light && player.battery > 0
    const range = this.rules.sight * (lit ? 1.25 : player.crouched ? 0.45 : 0.75) * (this.state === 'chase' ? 1.5 : 1)
    if (distance > range) return false
    const bearing = Math.abs(wrap(Math.atan2(player.body.x - this.body.x, player.body.z - this.body.z) - this.yaw))
    const cone = this.state === 'chase' ? 2.2 : 1.05
    if (bearing > cone && distance > (player.crouched ? 1.1 : 2)) return false
    return this.sim.world.clear(this.body.floor, this.body, player.body, player.crouched ? EYE_CROUCHED : EYE_STANDING)
  }

  private perceive(dt: number) {
    if (this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat') return
    let best: Player | null = null
    for (const player of this.sim.players.values()) {
      const seen = this.sees(player)
      const before = this.awareness.get(player.id) ?? 0
      const closeness = seen ? 1 - gap(this.body, player.body) / (this.rules.sight * 1.6) : 0
      const after = seen ? before + (dt * (0.6 + 2.6 * Math.max(0, closeness))) / this.rules.noticeSeconds : Math.max(0, before - dt * 0.25)
      this.awareness.set(player.id, Math.min(1.2, after))
      if (seen && after >= 1 && (!best || gap(this.body, player.body) < gap(this.body, best.body))) best = player
      if (seen && after > 0.35 && before <= 0.35 && (this.state === 'patrol' || this.state === 'idle')) {
        this.enter('investigate')
        this.travel(player.body)
      }
    }
    if (best && (this.state !== 'chase' || (best.id !== this.target && this.unseen > 1))) this.chase(best)
  }

  private chase(player: Player) {
    const fresh = this.state !== 'chase'
    this.enter('chase')
    this.target = player.id
    this.unseen = 0
    this.lastSeen = { ...player.body }
    this.knownLocker = null
    if (!fresh) return
    this.sim.emit({ type: 'voice', line: 'spot' })
    this.sim.emit({ type: 'chase', player: player.id })
  }

  private think(dt: number) {
    switch (this.state) {
      case 'patrol':
        return this.patrol(dt)
      case 'idle':
        this.pause -= dt
        if (this.pause <= 0) this.enter('patrol')
        return
      case 'investigate':
        if (this.follow(dt, this.rules.walk * 1.7)) this.beginSearch(this.body)
        return
      case 'search':
        return this.search(dt)
      case 'chase':
        return this.pursue(dt)
      case 'attack':
        if (this.stateTime > 2.2) this.retreat()
        return
      case 'stunned':
        if (this.stateTime > STUN_SECONDS) this.beginSearch(this.body)
        return
      case 'retreat':
        if (this.follow(dt, this.rules.walk * 1.6) || this.stateTime > 25) this.enter('patrol')
    }
  }

  private allowed(floor: Floor, x: number) {
    return floor === 0 || x >= 0 || this.sim.night >= 2
  }

  private pointIn(room: (typeof rooms)[number]): Body {
    const area = pick(this.rng, room.rects)
    return {
      floor: room.floor,
      x: between(this.rng, area.x0 + 0.8, Math.max(area.x0 + 0.8, area.x1 - 0.8)),
      z: between(this.rng, area.z0 + 0.8, Math.max(area.z0 + 0.8, area.z1 - 0.8)),
    }
  }

  private chooseDestination(): Body {
    const candidates = Array.from({ length: 7 }, () => pick(this.rng, destinations))
      .filter((room) => this.allowed(room.floor, room.rects[0].x0 + 1))
      .map((room) => this.pointIn(room))
    if (candidates.length === 0) return { ...EXIT, z: EXIT.z + 3 }
    const ideal = 6 + this.menace * 50
    const score = (point: Body) => Math.abs(this.playerDistance(point) - ideal) + this.rng() * 14
    return candidates.map((point) => ({ point, score: score(point) })).sort((a, b) => a.score - b.score)[0].point
  }

  private patrol(dt: number) {
    if (!this.goal) this.travel(this.chooseDestination())
    if (!this.follow(dt, this.riding ? this.rules.patrolRide : this.rules.walk)) return
    this.steal()
    this.enter('idle')
    this.pause = between(this.rng, 1.5, 4.5)
  }

  private steal() {
    if (!this.rules.thief || !this.sim.canSpareBottle()) return
    const loot = this.sim.items.find((item) => isBottle(item.kind) && gap(item, this.body) < 3.5)
    if (!loot) return
    this.sim.removeItem(loot.id)
    this.sim.emit({ type: 'voice', line: 'steal' })
  }

  private beginSearch(around: Body) {
    this.enter('search')
    this.lastSeen = { ...around }
    this.searchLeft = this.rules.searchSeconds
    this.visited.clear()
  }

  private search(dt: number) {
    this.searchLeft -= dt
    if (this.pause > 0) {
      this.pause -= dt
      this.yaw = wrap(this.yaw + Math.sin(this.stateTime * 1.7) * dt * 1.4)
      return
    }
    if (this.searchLeft <= 0) {
      this.target = null
      this.sim.emit({ type: 'voice', line: 'lost' })
      return this.enter('patrol')
    }
    if (!this.goal) this.travel(this.nextSearchPoint())
    if (!this.follow(dt, this.rules.walk * 1.5)) return
    this.goal = null
    this.pause = between(this.rng, 0.8, 1.8)
    this.checkLocker()
  }

  private nextSearchPoint(): Body {
    const around = this.lastSeen ?? this.body
    const locker = lockers.find((entry) => !this.visited.has(entry.id) && gap(entry, around) < 9 && this.rng() < 0.5)
    if (locker) {
      this.visited.add(locker.id)
      return { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.8, z: locker.z + Math.cos(locker.yaw) * 0.8 }
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const point = { floor: around.floor, x: around.x + between(this.rng, -9, 9), z: around.z + between(this.rng, -9, 9) }
      if (roomAt(point.floor, point.x, point.z) && this.allowed(point.floor, point.x)) return point
    }
    return around
  }

  private checkLocker() {
    for (const player of this.sim.players.values()) {
      if (player.status !== 'hidden' || player.locker === null || gap(this.body, lockers[player.locker]) > 1.8) continue
      if (this.rng() < this.rules.lockerChance * 2.2) this.grab(player)
    }
  }

  private pursue(dt: number) {
    const player = this.target ? this.sim.players.get(this.target) : undefined
    if (!player || (player.status !== 'active' && player.status !== 'hidden')) {
      this.target = null
      return this.beginSearch(this.body)
    }
    if (this.knownLocker !== null && player.status === 'hidden') {
      const locker = lockers[this.knownLocker]
      if (!this.goal) this.travel({ floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.8, z: locker.z + Math.cos(locker.yaw) * 0.8 })
      if (this.follow(dt, this.rules.walk * 1.4) || gap(this.body, locker) < 1.2) this.grab(player)
      return
    }
    this.knownLocker = null
    this.unseen = this.sees(player) ? 0 : this.unseen + dt
    if (this.unseen < 1.4 && player.status === 'active') this.lastSeen = { ...player.body }
    const goal = this.lastSeen ?? this.body
    this.repath -= dt
    if (this.repath <= 0) {
      this.repath = 0.3
      if (!this.goal || gap(this.goal, goal) > 0.4) this.travel(goal)
    }
    const boost = this.fury > 0 ? 1.12 : 1
    const arrived = this.follow(dt, (this.riding ? this.rules.ride : this.rules.run) * boost)
    if ((arrived && this.unseen > 1.4) || this.unseen > 9) {
      this.sim.emit({ type: 'escaped' })
      this.beginSearch(goal)
    }
  }

  private touch() {
    if (this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat' || this.state === 'absent') return
    for (const player of this.sim.players.values()) {
      if (player.status !== 'active' || gap(this.body, player.body) > (this.riding ? CATCH.bike : CATCH.foot)) continue
      if (this.state !== 'chase' && !this.sees(player)) continue
      if (this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING)) return this.grab(player)
    }
  }

  private grab(player: Player) {
    this.dismount()
    this.enter('attack')
    this.yaw = Math.atan2(player.body.x - this.body.x, player.body.z - this.body.z)
    this.sim.capture(player)
  }

  private travel(goal: Body) {
    this.goal = { ...goal }
    this.path = findPath(this.body, goal, { doorPenalty: (door) => (this.sim.world.doorLocked[door] ? Infinity : this.sim.world.doorOpen[door] ? 0 : 3), shutters: this.sim.world.shutters }) ?? []
    this.step = 0
    this.considerRiding()
  }

  reroute() {
    if (this.goal) this.travel(this.goal)
  }

  private considerRiding() {
    if (this.riding || this.path.length < 34 || !canRide(this.body)) return
    if (gap(this.body, this.bike) > 2.2) return
    this.riding = true
    this.body = { floor: this.bike.floor, x: this.bike.x, z: this.bike.z }
    this.doorTimer = -MOUNT_SECONDS
  }

  private dismount() {
    if (!this.riding) return
    this.riding = false
    this.bike = { ...this.body, yaw: this.yaw }
  }

  private recoverBike(dt: number) {
    const useful = !this.riding && ['patrol', 'chase'].includes(this.state) && canRide(this.body) && this.path.length - this.step > 40 && gap(this.body, this.bike) > 2.2
    const watched = this.sim.standing().some((player) => this.watching(player, this.body) || this.watching(player, this.bike))
    this.bikeLost = useful && !watched ? this.bikeLost + dt : 0
    if (this.bikeLost < OFFSCREEN_BIKE_SECONDS) return
    this.bikeLost = 0
    this.bike = { ...this.body, yaw: this.yaw }
    this.riding = true
  }

  private watching(player: Player, body: Body) {
    return gap(player.body, body) < 45 && this.sim.world.clear(body.floor, player.body, body, EYE_STANDING)
  }

  private follow(dt: number, speed: number): boolean {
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
    if (this.doorTimer > (this.state === 'chase' ? 0.8 : 1.3)) {
      this.doorTimer = 0
      this.sim.setDoor(door.id, true, this.state === 'chase')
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

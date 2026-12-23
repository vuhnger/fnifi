import { type Floor, type Opening, CEILING_HEIGHT, EXIT, doors, roomAt, rooms, stairAt } from './building.ts'
import { lockers } from './furniture.ts'
import { type PathCost, doorAt, findPath, isWalkable, regionFrom, walkableLine } from './nav.ts'
import { type Rng, between, pick } from './rng.ts'
import { type NightRules, EYE_CROUCHED, EYE_STANDING, isBottle } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import type { BikeView, MonsterState, MonsterView } from './state.ts'
import { type Body, canRide } from './world.ts'
import { DOOR_HEIGHT } from './plan.ts'

const FOOT = { radius: 0.27, turn: 9 }
const BIKE = { radius: 0.3, turn: 2.8 }
const MOUNT_SECONDS = 0.7
const STUN_SECONDS = 3
const CATCH = { foot: 0.95, bike: 1.15 }
const HEARING_THROUGH_FLOOR = 0.45
const OFFSCREEN_BIKE_SECONDS = 7
const WATCH_RANGE = 45
const CRAWL_NIGHT = 4
const LAST_NIGHT = 5
const DOOR_EASE = 0.6
const RISE_SECONDS = 0.6
const DROP_SECONDS = 0.35
const SCUTTLE_SECONDS = 1.2
const GRACE_SECONDS = 1.5
const POUNCE = 4.5
const FACING = 1.2
const DARK_SIGHT = 18
const PRESENCE = 6
const WARP_DISTANCE = 9.5
const WARP_SAMPLES = 40
const SATED_SECONDS = 30
const UNCLINGABLE = ['void', 'stairs', 'canteen', 'shaft']

type Grip = 'none' | 'rise' | 'ceiling' | 'drop' | 'floor'

const gap = (a: Body, b: Body) => (a.floor === b.floor ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity)
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const flat = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.z - b.z)
const destinations = rooms.filter((room) => !['stairs', 'shaft', 'void'].includes(room.kind))

function fromOpening({ x, z, alongX, width }: Opening, spot: { x: number; z: number }) {
  const along = Math.abs(alongX ? spot.x - x : spot.z - z)
  const through = Math.abs(alongX ? spot.z - z : spot.x - x)
  return Math.hypot(through, Math.max(0, along - width / 2))
}

export function clingable(body: Body) {
  if (stairAt(body.x, body.z)) return false
  const room = roomAt(body.floor, body.x, body.z)
  return room ? !UNCLINGABLE.includes(room.kind) : doorAt(body) >= 0
}

export class Monster {
  body: Body = { ...EXIT }
  yaw = 0
  speed = 0
  riding = false
  state: MonsterState = 'absent'
  bike: BikeView = { ...EXIT, yaw: 0 }
  target: string | null = null
  menace = 0
  cling = -1

  private grip: Grip = 'none'
  private gripTime = 0
  private gripLeft = 0
  private fallFrom = 0
  private grace = 0
  private slip = 0
  private climbRest = 0
  private warpRest = 0
  private slipRest = 0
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
    return { ...this.body, yaw: this.yaw, speed: this.speed, state: this.state, riding: this.riding, target: this.target, cling: this.cling }
  }

  arrive() {
    this.body = { floor: EXIT.floor, x: EXIT.x, z: EXIT.z + 1 }
    this.yaw = 0
    this.riding = true
    this.bike = { ...this.body, yaw: 0 }
    this.enter('patrol')
    this.stand()
    this.climbRest = 12
    this.warpRest = 20
    this.sim.emit({ type: 'arrival' })
  }

  reset() {
    this.enter('absent')
    this.stand()
    this.grace = 0
    this.slip = 0
    this.climbRest = 0
    this.warpRest = 0
    this.slipRest = 0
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
    this.stand()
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
    if (!this.aloft) this.sim.emit({ type: 'voice', line: 'hear' })
  }

  investigate(spot: Body) {
    if (this.state !== 'patrol' && this.state !== 'idle') return
    this.enter('investigate')
    this.travel(spot)
  }

  sate() {
    this.menace = 1
    this.climbRest = Math.max(this.climbRest, SATED_SECONDS)
    this.warpRest = Math.max(this.warpRest, SATED_SECONDS)
  }

  stun() {
    if (this.state === 'absent') return
    this.letGo()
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
    this.slip = Math.max(0, this.slip - dt)
    this.climbRest = Math.max(0, this.climbRest - dt)
    this.slipRest = Math.max(0, this.slipRest - dt)
    if (this.grace > 0 && this.exposed()) this.grace = Math.max(0, this.grace - dt)
    this.mutter(dt)
    this.perceive(dt)
    this.recoverBike(dt)
    this.track(dt)
    this.hold(dt)
    if (this.grip !== 'rise' && this.grip !== 'drop') this.act(dt)
    if (this.grip === 'ceiling') this.cling = Math.min(this.overhead(), this.cling)
    if (this.riding) this.bike = { ...this.body, yaw: this.yaw }
    this.touch()
  }

  private act(dt: number) {
    const before = this.body
    this.think(dt)
    if (this.aloft && !clingable(this.body)) {
      this.body = before
      this.letGo()
    }
    this.considerWarp(dt)
  }

  private get aloft() {
    return this.grip === 'rise' || this.grip === 'ceiling'
  }

  private get harmless() {
    return this.aloft || this.grip === 'drop' || this.grace > 0
  }

  private exposed() {
    return this.sim.standing().some((player) => gap(player.body, this.body) < PRESENCE || this.watching(player, this.body))
  }

  private take(grip: Grip, seconds: number) {
    this.grip = grip
    this.gripTime = 0
    this.gripLeft = seconds
  }

  private stand() {
    this.take('none', 0)
    this.cling = -1
  }

  private crouch(seconds: number) {
    this.take('floor', seconds)
    this.cling = 0
  }

  private climb(seconds: number) {
    this.dismount()
    this.take('rise', seconds)
    this.cling = 0
  }

  private letGo() {
    if (!this.aloft) return
    this.fallFrom = this.cling
    this.grace = GRACE_SECONDS
    this.climbRest = this.sim.night >= LAST_NIGHT ? between(this.rng, 16, 30) : between(this.rng, 25, 45)
    this.take('drop', this.sim.night >= LAST_NIGHT && this.state !== 'stunned' ? between(this.rng, 1.2, 4) : SCUTTLE_SECONDS)
  }

  private hold(dt: number) {
    this.gripTime += dt
    if (this.grip === 'rise') {
      this.cling = CEILING_HEIGHT * Math.min(1, this.gripTime / RISE_SECONDS)
      if (this.gripTime >= RISE_SECONDS) this.take('ceiling', this.gripLeft)
    } else if (this.grip === 'ceiling') {
      this.cling = Math.min(this.overhead(), this.cling + 3 * dt)
      const ahead = this.path.slice(this.step, this.step + 4)
      if (this.gripTime >= this.gripLeft || !ahead.every(clingable)) this.letGo()
    } else if (this.grip === 'drop') {
      const fallen = Math.min(1, this.gripTime / DROP_SECONDS)
      this.cling = this.fallFrom * (1 - fallen * fallen)
      if (fallen === 1) this.crouch(this.gripLeft)
    } else if (this.grip === 'floor') {
      if (!clingable(this.body) || (this.gripTime >= this.gripLeft && this.state !== 'stunned')) this.stand()
    }
  }

  private overhead() {
    const near = [this.body, ...this.path.slice(Math.max(0, this.step - 4), this.step + 6)]
    const crossed = doors.filter((door) => door.floor === this.body.floor && fromOpening(door, this.body) < DOOR_EASE * 2 && near.some((node) => fromOpening(door, node) < 0.3))
    const distance = Math.min(DOOR_EASE * 2, ...crossed.map((door) => fromOpening(door, this.body)))
    return DOOR_HEIGHT + (CEILING_HEIGHT - DOOR_HEIGHT) * Math.max(0, distance / DOOR_EASE - 1)
  }

  private considerClimb() {
    if (this.sim.night < CRAWL_NIGHT || this.grip !== 'none' || this.climbRest > 0 || !clingable(this.body) || this.overhead() < CEILING_HEIGHT) return
    if (this.rng() < (this.sim.night >= LAST_NIGHT ? 0.55 : 0.4)) this.climb(between(this.rng, 14, 26))
    else this.climbRest = 6
  }

  private considerWarp(dt: number) {
    if (this.sim.night < CRAWL_NIGHT) return
    this.warpRest = Math.max(0, this.warpRest - dt)
    if (this.warpRest > 0 || !['patrol', 'idle', 'search'].includes(this.state)) return
    this.warpRest = 1
    if (this.present().some((player) => this.witnesses(player))) return
    const point = this.hideout(14 + this.menace * 25)
    if (point) this.warp(point)
  }

  private warp(point: Body) {
    this.dismount()
    this.enter('idle')
    this.stand()
    this.body = point
    this.pause = between(this.rng, 1.5, 3)
    this.target = null
    this.awareness.clear()
    this.stuck = 0
    this.bikeLost = 0
    this.grace = GRACE_SECONDS
    this.warpRest = this.sim.night >= LAST_NIGHT ? between(this.rng, 28, 50) : between(this.rng, 45, 75)
    const nearest = this.nearestTo(point)
    if (nearest) this.yaw = Math.atan2(nearest.body.x - point.x, nearest.body.z - point.z)
    if (clingable(point) && this.overhead() === CEILING_HEIGHT && this.rng() < 0.5) {
      this.take('ceiling', between(this.rng, 8, 16))
      this.cling = CEILING_HEIGHT
    }
    this.sim.emit({ type: 'warp', ...point })
  }

  private present() {
    return [...this.sim.players.values()].filter((player) => player.status !== 'dead')
  }

  private nearestTo(point: Body) {
    const standing = this.sim.standing()
    const cost = (player: Player) => flat(player.body, point) + (player.body.floor === point.floor ? 0 : 25)
    return standing.reduce<Player | null>((best, player) => (best && cost(best) <= cost(player) ? best : player), null)
  }

  private witnesses(player: Player) {
    const distance = gap(player.body, this.body)
    const bright = this.riding || this.sim.powered || (player.light && player.battery > 0)
    if (distance > (bright ? WATCH_RANGE : DARK_SIGHT) || !this.watching(player, this.body)) return false
    const bearing = Math.atan2(this.body.x - player.body.x, this.body.z - player.body.z)
    return distance < PRESENCE || Math.abs(wrap(bearing - player.yaw)) < FACING
  }

  private hideout(ideal: number): Body | null {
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

  private mutter(dt: number) {
    this.muttering -= dt
    if (this.muttering > 0 || this.aloft || !['patrol', 'idle', 'search'].includes(this.state)) return
    this.muttering = between(this.rng, 9, 20)
    this.sim.emit({ type: 'voice', line: 'mutter' })
  }

  private playerDistance(from: Body) {
    let nearest = Infinity
    const standing = this.sim.standing()
    for (const player of standing.length > 0 ? standing : this.present()) {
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
    if (this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat' || this.slip > 0) return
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
    if (best && this.aloft && gap(this.body, best.body) > POUNCE) return this.stalk(best, dt)
    if (best && (this.state !== 'chase' || (best.id !== this.target && this.unseen > 1))) this.chase(best)
  }

  private stalk(player: Player, dt: number) {
    const left = this.repath - dt
    this.repath = left
    if (this.state === 'investigate' && left > 0) return
    this.enter('investigate')
    this.repath = 0.6
    this.travel(player.body)
  }

  private chase(player: Player) {
    const fresh = this.state !== 'chase'
    this.letGo()
    this.enter('chase')
    this.target = player.id
    this.unseen = 0
    this.lastSeen = { ...player.body }
    this.knownLocker = null
    if (!fresh) return
    if (this.sim.night >= LAST_NIGHT && this.grip === 'none' && !this.riding && clingable(this.body) && this.rng() < 0.4) this.crouch(between(this.rng, 3, 6))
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
        if (this.follow(dt, this.rules.walk * (this.aloft ? 1.25 : 1.7))) this.beginSearch(this.body)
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
    if (!this.goal) {
      this.considerClimb()
      this.travel(this.chooseDestination())
      if (this.aloft) return
    }
    if (!this.follow(dt, this.riding ? this.rules.patrolRide : this.rules.walk)) return
    this.steal()
    this.enter('idle')
    this.pause = between(this.rng, 1.5, 4.5)
  }

  private steal() {
    if (this.aloft || !this.rules.thief || !this.sim.canSpareBottle()) return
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
      if (!this.aloft) this.sim.emit({ type: 'voice', line: 'lost' })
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
    if (this.harmless) return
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
      if (this.follow(dt, this.rules.walk * 1.4) || gap(this.body, locker) < 1.2) this.seize(player)
      return
    }
    this.knownLocker = null
    this.unseen = this.sees(player) ? 0 : this.unseen + dt
    if (this.unseen < 1.4 && player.status === 'active') this.lastSeen = { ...player.body }
    if (this.considerSlip(player)) return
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

  private considerSlip(player: Player) {
    const distance = gap(this.body, player.body)
    if (this.sim.night < LAST_NIGHT || this.riding || this.slipRest > 0 || this.stateTime < 2.5 || this.unseen > 0 || distance < 6 || distance > 14) return false
    if (!clingable(this.body) || this.overhead() < CEILING_HEIGHT) return false
    this.slipRest = 5
    if (this.rng() > 0.35) return false
    const refuge = this.hideout(distance + 8)
    if (!refuge) return false
    this.enter('patrol')
    this.target = null
    this.awareness.clear()
    this.slip = between(this.rng, 4, 6)
    this.slipRest = between(this.rng, 30, 50)
    this.climb(between(this.rng, 10, 16))
    this.travel(refuge)
    this.sim.emit({ type: 'escaped' })
    return true
  }

  private seize(player: Player) {
    if (!this.harmless) this.grab(player)
  }

  private touch() {
    if (this.harmless || this.state === 'attack' || this.state === 'stunned' || this.state === 'retreat' || this.state === 'absent') return
    for (const player of this.sim.players.values()) {
      if (player.status !== 'active' || gap(this.body, player.body) > (this.riding ? CATCH.bike : CATCH.foot)) continue
      if (this.state !== 'chase' && !this.sees(player)) continue
      if (this.sim.world.clear(this.body.floor, this.body, player.body, EYE_STANDING)) return this.grab(player)
    }
  }

  private grab(player: Player) {
    this.dismount()
    this.stand()
    this.enter('attack')
    this.yaw = Math.atan2(player.body.x - this.body.x, player.body.z - this.body.z)
    this.sim.capture(player)
  }

  private travel(goal: Body) {
    this.goal = { ...goal }
    this.path = findPath(this.body, goal, this.passage(3)) ?? []
    this.step = 0
    this.considerRiding()
  }

  private passage(closed: number): PathCost {
    const { doorLocked, doorOpen, shutters } = this.sim.world
    return { doorPenalty: (door) => (doorLocked[door] ? Infinity : doorOpen[door] ? 0 : closed), shutters }
  }

  reroute() {
    if (this.goal) this.travel(this.goal)
  }

  private considerRiding() {
    if (this.riding || this.grip !== 'none' || this.path.length < 34 || !canRide(this.body)) return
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
    const useful = !this.riding && this.grip === 'none' && ['patrol', 'chase'].includes(this.state) && canRide(this.body) && this.path.length - this.step > 40 && gap(this.body, this.bike) > 2.2
    const watched = this.sim.standing().some((player) => this.watching(player, this.body) || this.watching(player, this.bike))
    this.bikeLost = useful && !watched ? this.bikeLost + dt : 0
    if (this.bikeLost < OFFSCREEN_BIKE_SECONDS) return
    this.bikeLost = 0
    this.bike = { ...this.body, yaw: this.yaw }
    this.riding = true
  }

  private watching(player: Player, body: Body) {
    return gap(player.body, body) < WATCH_RANGE && this.sim.world.clear(body.floor, player.body, body, EYE_STANDING)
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

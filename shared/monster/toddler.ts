import { angleOff, approach, bearing, clamp, distance } from '../common/math.ts'
import { BEAM, EYE_STANDING, PLAYER_RADIUS, TODDLER } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { ToddlerAct, ToddlerMood } from '../game/state.ts'
import type { Body } from '../map/world.ts'
import { isSneaking } from '../player/sneaking.ts'

const HALL = { x: { least: 92.2, most: 102 }, z: { least: 4, most: 12.6 } }
const CORRIDOR = { x: { least: 62, most: 116 }, z: { least: 16, most: 17.2 } }
const TURN_RATE = 3
const FRONT = 1.9
const BUSY: readonly ToddlerMood[] = ['lunge', 'lift']

const isIndoors = ({ z }: Body) => z < TODDLER.gate.z
const confine = ({ floor, x, z }: Body, from: Body): Body => {
  const room = isIndoors(from) ? HALL : CORRIDOR
  return { floor, x: clamp(x, room.x.least, room.x.most), z: clamp(z, room.z.least, room.z.most) }
}

export class Toddler {
  body: Body = { ...TODDLER.seat }
  yaw = 0
  mood: ToddlerMood = 'cover'
  since = 0
  private readonly sim: Simulation
  private home: Body = { ...TODDLER.seat }
  private rest: ToddlerMood = 'cover'
  private victim: Player | null = null
  private ease = 0
  private grabs = 0
  private readonly shaken = new Map<string, number>()
  private readonly lifts = new Map<string, number>()

  constructor(sim: Simulation) {
    this.sim = sim
  }

  get isBusy() {
    return BUSY.includes(this.mood)
  }

  get target() {
    return this.victim?.id ?? null
  }

  turn(mood: ToddlerMood, act?: ToddlerAct) {
    this.mood = mood
    this.since = 0
    if (mood === this.rest) this.grabs = 0
    if (act) this.tell(act)
  }

  settle(at: Body, mood: ToddlerMood) {
    this.home = { ...at }
    this.rest = mood
    this.turn(mood)
  }

  seen() {
    return this.sim.standing().filter(({ status, taken, sheltered, body }) => status === 'active' && !taken && sheltered === 0 && body.floor === this.body.floor && distance(body, this.body) < TODDLER.sight && this.sim.world.clear(body.floor, this.body, body, EYE_STANDING))
  }

  restless() {
    return this.seen().filter((player) => this.notices(player)).sort((a, b) => distance(a.body, this.body) - distance(b.body, this.body))[0]
  }

  private notices(player: Player) {
    if (player.hold?.kind === 'toy') return true
    return player.speed > TODDLER.still && (!isSneaking(player) || distance(player.body, this.body) < TODDLER.near)
  }

  within(reach: number) {
    return this.seen().find(({ body }) => distance(body, this.body) < reach && angleOff(this.body, this.yaw, body) < FRONT)
  }

  face(place: Body, dt: number) {
    const off = bearing(this.body, place) - this.yaw
    this.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * approach(dt, TURN_RATE)
  }

  crawl(goal: Body, speed: number, dt: number) {
    const left = distance(this.body, goal)
    if (left < 0.05) return true
    this.face(goal, dt)
    const share = Math.min(1, (speed * dt) / left)
    this.body = { floor: goal.floor, x: this.body.x + (goal.x - this.body.x) * share, z: this.body.z + (goal.z - this.body.z) * share }
    return share === 1
  }

  goBack(dt: number) {
    return this.crawl(this.home, TODDLER.speed.back, dt)
  }

  reachFor(player: Player) {
    this.victim = player
    this.turn('lunge', 'lunge')
  }

  lift(player: Player) {
    this.sim.release(player)
    player.taken = 'lifted'
    this.victim = player
    this.ease = 0
    this.grabs++
    this.lifts.set(player.id, (this.lifts.get(player.id) ?? 0) + 1)
    this.turn('lift', 'lift')
  }

  update(dt: number) {
    this.since += dt
    if (this.mood === 'lunge') this.lunge(dt)
    else if (this.mood === 'lift') this.carry(dt)
  }

  private lunge(dt: number) {
    const { victim } = this
    if (!victim || !this.seen().includes(victim) || this.since > TODDLER.lungeSeconds) return this.giveUp()
    this.crawl(confine(victim.body, this.body), TODDLER.speed.lunge, dt)
    if (distance(this.body, victim.body) < TODDLER.reach) this.lift(victim)
  }

  private giveUp() {
    this.victim = null
    this.turn(this.rest)
  }

  private isHeld(player: Player) {
    return this.sim.players.get(player.id) === player && player.status === 'active' && player.taken === 'lifted'
  }

  private carry(dt: number) {
    const { victim } = this
    if (!victim || !this.isHeld(victim)) return this.letGo()
    const { rise, height, low, ahead, seconds, dazzle } = TODDLER.lift
    const ceiling = isIndoors(this.body) ? height : low
    victim.height = Math.min(ceiling, rise * this.since)
    victim.body = this.sim.world.move(this.body, Math.sin(this.yaw) * ahead, Math.cos(this.yaw) * ahead, PLAYER_RADIUS)
    this.ease += dt * dazzle * this.sim.standing().filter((player) => player !== victim && this.isLitBy(player)).length
    if (this.ease >= this.grip(victim)) return this.setDown(victim)
    if (this.since > seconds) this.drop(victim)
  }

  private grip({ id }: Player) {
    return 1 + TODDLER.lift.harder * (this.lifts.get(id)! - 1) + TODDLER.lift.crowd * Math.max(0, this.sim.standing().length - 2)
  }

  private isLitBy(player: Player) {
    return player.status === 'active' && this.sim.isLit(player) && player.body.floor === this.body.floor && distance(player.body, this.body) < BEAM.range && angleOff(player.body, player.yaw, this.body) < BEAM.angle && angleOff(this.body, this.yaw, player.body) < TODDLER.lift.face && this.sim.world.clear(player.body.floor, player.body, this.body, EYE_STANDING)
  }

  struggle(player: Player) {
    const { time } = this.sim
    if (player !== this.victim || this.mood !== 'lift' || time < (this.shaken.get(player.id) ?? 0)) return
    this.shaken.set(player.id, time + TODDLER.lift.shakeSeconds)
    this.ease += TODDLER.lift.shake
  }

  hear(source: Body) {
    if (this.mood === 'lift' && this.victim && distance(source, this.victim.body) > 0.5) this.ease += TODDLER.lift.call
  }

  private setDown(player: Player) {
    const { grabs } = this
    this.letGo()
    player.sheltered = TODDLER.lift.shelter
    this.tell('release', player.id)
    if (this.rest === 'crawl' || grabs >= TODDLER.grabs) return
    this.turn(this.rest === 'cover' ? 'peek' : 'stir')
    this.grabs = grabs
  }

  private drop(player: Player) {
    this.letGo()
    this.tell('drop', player.id)
    this.sim.capture(player, 'caught', 'toddler')
  }

  letGo() {
    if (this.victim?.taken === 'lifted') Object.assign(this.victim, { taken: null, height: 0 })
    if (this.isBusy) this.giveUp()
  }

  private tell(act: ToddlerAct, player = this.target) {
    this.sim.emit({ type: 'toddler', act, player, ...this.body })
  }
}

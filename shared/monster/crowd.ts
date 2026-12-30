import { angleOff, approach, clamp, distance } from '../common/math.ts'
import { type Rng, between } from '../common/rng.ts'
import { BEAM, CROWD, EYE_STANDING, SPEED } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type Opening, heightAt, passages, roomAt } from '../map/building.ts'
import { Flow, UNREACHED } from '../map/flow.ts'
import { SIZE, cellCenter, cellFloor, doorOfCell, findSteps, nearestCell, rankOf, stepTo, walkable, walkableCount, xs, zs } from '../map/grid.ts'
import { type Body, gap } from '../map/world.ts'
import { type Figure, type FigureMode, writePack } from './pack.ts'

type Runner = Figure & {
  from: number
  to: number
  share: number
  lane: { x: number; z: number }
  pace: number
  fright: number
  fled: Body
  host: string | null
  front: Flow | null
  awake: number
}

const GROUNDS: Record<number, readonly string[]> = { 0: ['corridor0', 'entrance', 'kitchen', 'canteen'], 1: ['corridor1', 'mezzanine'] }
const WEST_LIMIT = 88.5
const HALL = 'canteen'
const LANE = 0.13
const PACK_SECONDS = 0.1
const PREY_SECONDS = 0.35
const LIGHT_SECONDS = 0.2
const PERSONAL = 2
const CROWDING = 1.3
const ARRIVED = 2
const DREAD = { reach: 1.8, weight: 3 }
const GRIPS = [
  { turn: 0.55, lift: 0.5, radius: 0.46 }, { turn: -0.75, lift: 0.3, radius: 0.44 }, { turn: 2.6, lift: 0.6, radius: 0.3 }, { turn: -2.3, lift: 0.4, radius: 0.32 },
  { turn: 0, lift: 0.05, radius: 0.5 }, { turn: 1.6, lift: 0.1, radius: 0.42 }, { turn: -1.6, lift: 0.6, radius: 0.4 }, { turn: 3.1, lift: 0.1, radius: 0.4 },
]
const PAUSE_SECONDS = 0.3
export const HALL_FLOOR = { floor: 0, x: 131.2, z: 9.3 } as const
const OUTSIDE: readonly Body[] = [{ floor: 0, x: 113.5, z: 16.4 }, { floor: 0, x: 118, z: 8.6 }, { floor: 1, x: 113, z: 16 }]

const grounds = new Uint8Array(walkable.length)
const hall = new Uint8Array(walkable.length)
walkable.forEach((isOpen, index) => {
  const floor = isOpen ? cellFloor(index) : -1
  if (floor < 0 || floor > 1 || xs[index] < WEST_LIMIT) return
  const room = roomAt(floor, xs[index], zs[index])
  if (!room || !GROUNDS[floor].includes(room.id)) return
  grounds[index] = 1
  if (room.id === HALL) hall[index] = 1
})
const START_DRAWS = 500
const groundCells = [...grounds.keys()].filter((index) => grounds[index] === 1)
const covers = (index: number) => grounds[index] === 1

const surfaceAt = ({ floor, x, z }: Body) => heightAt(floor, x, z)
export const isInArena = ({ floor, x, z }: Body) => covers(nearestCell(floor, x, z))
export const isInHall = ({ floor, x, z }: Body) => hall[nearestCell(floor, x, z)] === 1

export class Crowd {
  readonly runners: Runner[]
  readonly fronts: readonly { goal: Body; mouth: Body; flow: Flow }[]
  isAsleep = false
  private readonly sim: Simulation
  private readonly rng: Rng
  private readonly home = new Flow(covers)
  private readonly prey = new Flow(covers)
  private readonly taken = new Uint8Array(walkableCount)
  private readonly strain = new Map<number, number>()
  private readonly burden = new Map<string, number>()
  private readonly shaken = new Map<string, number>()
  private readonly fallen = new Set<string>()
  private readonly ways = { doorPenalty: (door: number) => (this.sim.world.doorLocked[door] ? Infinity : 0), canScale: true }
  private pack = ''
  private packIn = 0
  private preyIn = 0
  private lightIn = 0

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
    this.home.aim([HALL_FLOOR], this.ways)
    this.fronts = OUTSIDE.map((goal) => {
      const flow = new Flow(covers)
      flow.aim([goal], this.ways)
      return { goal, mouth: this.findMouth(flow), flow }
    })
    this.runners = Array.from({ length: CROWD.size }, (_, index) => this.createRunner(this.startCell(index < CROWD.early)))
  }

  private findMouth(flow: Flow) {
    let index = nearestCell(HALL_FLOOR.floor, HALL_FLOOR.x, HALL_FLOOR.z)
    while (hall[index] === 1) {
      const count = findSteps(index, this.ways)
      const next = [...stepTo.subarray(0, count)].filter(covers).reduce((best, step) => (flow.from(step) < flow.from(best) ? step : best), index)
      if (next === index) break
      index = next
    }
    return cellCenter(index)
  }

  private startCell(isInside: boolean) {
    const players = this.sim.standing()
    const measureClearance = (index: number) => Math.min(...players.map(({ body }) => gap(body, cellCenter(index))))
    const isOpen = (index: number) => (hall[index] === 1) === isInside && this.home.from(index) !== UNREACHED
    for (let draw = 0; draw < START_DRAWS; draw++) {
      const index = groundCells[Math.floor(this.rng() * groundCells.length)]
      if (isOpen(index) && measureClearance(index) > CROWD.startDistance) return index
    }
    return groundCells.filter((index) => isOpen(index) && this.taken[rankOf[index]] === 0).reduce((best, index) => (measureClearance(index) > measureClearance(best) ? index : best))
  }

  private createRunner(index: number): Runner {
    const { rng } = this
    const cell = cellCenter(index)
    this.taken[rankOf[index]]++
    return { ...cell, y: surfaceAt(cell), mode: 'mill', from: index, to: index, share: 1, lane: { x: between(rng, -LANE, LANE), z: between(rng, -LANE, LANE) }, pace: between(rng, 0.85, 1.15), fright: 0, fled: cell, host: null, front: null, awake: 0 }
  }

  runnerBody(runner: Runner): Body {
    return { floor: cellFloor(runner.share < 0.5 ? runner.from : runner.to), x: runner.x, z: runner.z }
  }

  get inside() {
    return this.runners.filter(({ to, host }) => host === null && hall[to] === 1).length
  }

  clings(id: string) {
    return this.runners.filter(({ host }) => host === id).length
  }

  update(dt: number) {
    this.lightIn -= dt
    if (this.lightIn <= 0) this.scare()
    this.preyIn -= dt
    if (this.preyIn <= 0) this.scent()
    for (const runner of this.runners) {
      runner.fright = Math.max(0, runner.fright - dt)
      runner.awake = Math.max(0, runner.awake - dt)
      if (runner.host === null) this.run(runner, dt)
      else this.cling(runner)
    }
    for (const player of this.sim.players.values()) this.weigh(player, dt)
    this.batter()
    this.packIn -= dt
    if (this.packIn > 0) return
    this.packIn = PACK_SECONDS
    this.pack = writePack(this.runners)
  }

  private isCompany(id: string, body: Body, reach: number) {
    return this.sim.standing().some((other) => other.id !== id && gap(other.body, body) < reach)
  }

  private roomOn({ id, status, body, sheltered }: Player) {
    if (sheltered > 0 || (status !== 'active' && !(status === 'downed' && this.fallen.has(id)))) return 0
    if (status === 'downed') return this.isCompany(id, body, PERSONAL) ? 0 : CROWD.most.alone
    return this.isCompany(id, body, CROWD.company) ? CROWD.most.together : CROWD.most.alone
  }

  private scent() {
    this.preyIn = PREY_SECONDS
    const bodies = [...this.sim.players.values()].filter((player) => this.clings(player.id) < this.roomOn(player)).map(({ body }) => body)
    this.prey.aim(bodies, this.ways, Math.round(CROWD.notice / SIZE))
  }

  private scare() {
    this.lightIn = LIGHT_SECONDS
    const bearers = this.sim.standing().filter((player) => player.status === 'active' && this.sim.isLit(player))
    for (const runner of this.runners) {
      const body = this.runnerBody(runner)
      const bearer = bearers.find((player) => runner.host !== player.id && gap(player.body, body) < BEAM.range && angleOff(player.body, player.yaw, body) < BEAM.angle && this.sim.world.clear(body.floor, player.body, body, EYE_STANDING))
      if (bearer) this.light(runner, bearer.body)
    }
  }

  private light(runner: Runner, from: Body) {
    if (this.isAsleep && runner.awake === 0) return this.wake(runner)
    if (runner.host !== null) this.drop(runner)
    this.frighten(runner, from)
  }

  private frighten(runner: Runner, from: Body) {
    const isNew = runner.fright === 0
    runner.fright = between(this.rng, ...CROWD.frightSeconds)
    runner.fled = { ...from }
    runner.front = null
    if (!isNew || distance(cellCenter(runner.to), from) > distance(cellCenter(runner.from), from)) return
    ;[runner.from, runner.to, runner.share] = [runner.to, runner.from, 1 - runner.share]
    this.taken[rankOf[runner.from]]--
    this.taken[rankOf[runner.to]]++
  }

  private wake(runner: Runner) {
    if (this.runners.every(({ awake }) => awake === 0)) this.tell('woke', null, this.runnerBody(runner))
    runner.awake = CROWD.wake.seconds
  }

  hear(source: Body, radius: number) {
    if (!this.isAsleep) return
    const reach = radius * CROWD.wake.noise
    for (const runner of this.runners) if (gap(this.runnerBody(runner), source) < reach) this.wake(runner)
  }

  settle(posts: readonly Body[]) {
    this.isAsleep = true
    this.taken.fill(0)
    this.runners.forEach((runner, index) => {
      const cell = nearestCell(posts[index].floor, posts[index].x, posts[index].z)
      this.taken[rankOf[cell]]++
      Object.assign(runner, { ...posts[index], y: surfaceAt(posts[index]), from: cell, to: cell, share: 1, host: null, front: null, fright: 0, awake: 0, mode: 'rest' })
    })
  }

  charge(front: number, count: number) {
    const { flow, mouth } = this.fronts[front]
    const ready = this.runners.filter((runner) => runner.host === null && runner.fright === 0 && hall[runner.to] === 1)
    for (const runner of ready.sort((a, b) => flow.from(a.to) - flow.from(b.to)).slice(0, count)) runner.front = flow
    this.tell('rush', null, mouth)
  }

  private chooseMode(runner: Runner): FigureMode {
    if (runner.fright > 0) return 'flee'
    if (this.isAsleep && runner.awake === 0) return 'rest'
    const isBold = runner.mode === 'chase' || this.chasers < CROWD.bold[clamp(this.sim.players.size, 1, CROWD.bold.length) - 1]
    if (isBold && this.prey.from(runner.to) !== UNREACHED) return 'chase'
    return runner.front ? 'charge' : 'mill'
  }

  private get chasers() {
    return this.runners.filter(({ mode }) => mode === 'chase' || mode === 'cling').length
  }

  private run(runner: Runner, dt: number) {
    const isClimbing = cellFloor(runner.from) !== cellFloor(runner.to)
    if (runner.share >= 1) this.turn(runner)
    const [from, to] = [cellCenter(runner.from), cellCenter(runner.to)]
    if (runner.mode === 'chase' && this.grab(runner)) return
    if (runner.from === runner.to) runner.share += dt / PAUSE_SECONDS
    else {
      const speed = CROWD.speed[runner.mode === 'climb' || runner.mode === 'rest' ? 'mill' : (runner.mode as 'mill')] * runner.pace
      runner.share = Math.min(1, runner.share + (isClimbing ? dt / CROWD.climbSeconds : (dt * speed) / distance(from, to)))
    }
    if (runner.mode === 'rest') return
    const [bottom, top] = [surfaceAt(from), surfaceAt(to)]
    runner.x = from.x + (to.x - from.x) * runner.share + runner.lane.x
    runner.z = from.z + (to.z - from.z) * runner.share + runner.lane.z
    runner.y = bottom + (top - bottom) * runner.share
  }

  private turn(runner: Runner) {
    runner.from = runner.to
    runner.share = 0
    runner.mode = this.chooseMode(runner)
    if (runner.front && runner.front.from(runner.to) <= ARRIVED) runner.front = null
    if (runner.mode === 'rest') return
    const next = this.choose(runner)
    const door = doorOfCell[next]
    if (door >= 0 && !this.sim.world.doorOpen[door]) {
      this.strain.set(door, (this.strain.get(door) ?? 0) + PAUSE_SECONDS)
      return
    }
    this.taken[rankOf[runner.from]]--
    this.taken[rankOf[next]]++
    runner.to = next
    if (cellFloor(next) !== cellFloor(runner.from)) runner.mode = 'climb'
  }

  private batter() {
    for (const [door, strain] of this.strain) {
      if (strain < CROWD.rattle) continue
      this.strain.delete(door)
      this.sim.setDoor(door, true, true)
      this.tell('broke', null, passages[door] as Opening)
    }
  }

  private choose(runner: Runner) {
    const count = findSteps(runner.to, this.ways)
    const score = this.createScorer(runner)
    let best = runner.to
    let lowest = runner.mode === 'mill' ? this.rng() * 2.4 : score(best) + 0.5
    for (let i = 0; i < count; i++) {
      const next = stepTo[i]
      if (!covers(next)) continue
      const value = score(next) + Math.min(CROWDING, this.taken[rankOf[next]] * 0.4) + this.rng() * 0.6
      if (value >= lowest) continue
      best = next
      lowest = value
    }
    return best
  }

  private createScorer({ mode, fled, front, to }: Runner): (index: number) => number {
    if (mode === 'flee') return (index) => this.home.from(index) + Math.max(0, DREAD.reach - Math.hypot(xs[index] - fled.x, zs[index] - fled.z)) * DREAD.weight
    if (mode === 'chase') return (index) => this.prey.from(index)
    if (mode === 'charge' && front) return (index) => front.from(index)
    return (index) => (hall[index] !== hall[to] || cellFloor(index) !== cellFloor(to) ? Infinity : this.rng() * 4)
  }

  private grab(runner: Runner) {
    const body = this.runnerBody(runner)
    const victim = [...this.sim.players.values()].find((player) => gap(player.body, body) < CROWD.grab && this.clings(player.id) < this.roomOn(player))
    if (!victim) return false
    if (this.clings(victim.id) === 0 && victim.status === 'active') this.tell('grab', victim.id, victim.body)
    runner.host = victim.id
    this.taken[rankOf[runner.to]]--
    this.cling(runner)
    return true
  }

  private cling(runner: Runner) {
    const host = this.sim.players.get(runner.host!)
    if (!host || this.clings(host.id) > this.roomOn(host)) return this.drop(runner)
    const slot = this.runners.filter((other) => other.host === runner.host).indexOf(runner)
    const isDown = host.status === 'downed'
    const { turn, lift, radius } = isDown ? { turn: slot * 0.7 - 1, lift: 0, radius: 0.75 } : GRIPS[slot % GRIPS.length]
    const angle = host.yaw + turn
    runner.mode = isDown ? 'haul' : 'cling'
    runner.x = host.body.x + Math.sin(angle) * radius
    runner.z = host.body.z + Math.cos(angle) * radius
    runner.y = surfaceAt(host.body) + lift
  }

  private drop(runner: Runner) {
    const host = this.sim.players.get(runner.host!)
    const cell = nearestCell(cellFloor(runner.to), runner.x, runner.z)
    const index = host ? nearestCell(host.body.floor, host.body.x, host.body.z) : cell
    runner.host = null
    runner.from = runner.to = covers(index) ? index : runner.to
    runner.share = 1
    runner.mode = 'flee'
    this.taken[rankOf[runner.to]]++
    this.frighten(runner, host?.body ?? cellCenter(runner.to))
  }

  struggle(player: Player) {
    const { time } = this.sim
    if (player.status !== 'active' || time < (this.shaken.get(player.id) ?? 0)) return
    const runner = this.runners.find(({ host }) => host === player.id)
    if (!runner) return
    this.shaken.set(player.id, time + CROWD.shakeSeconds)
    this.drop(runner)
  }

  private weigh(player: Player, dt: number) {
    const count = this.clings(player.id)
    const { slow, heavy, held, relief } = CROWD.weary
    player.held = player.status === 'active' && count >= held
    player.clung = player.status === 'active' ? count : 0
    if (player.status === 'downed') return this.haul(player, count, dt)
    this.fallen.delete(player.id)
    if (this.isAsleep && player.status === 'active') this.disturb(player)
    if (count >= slow) player.wounded = Math.max(player.wounded, 0.3)
    if (count >= heavy) player.drugged = Math.max(player.drugged, 0.3)
    const burden = clamp((this.burden.get(player.id) ?? 0) + (dt * (count >= heavy ? count / held : -relief)) / CROWD.pullSeconds, 0, 1)
    this.burden.set(player.id, burden)
    if (burden < 1) return
    this.burden.set(player.id, 0)
    Object.assign(player, { held: false, clung: 0 })
    this.fallen.add(player.id)
    this.tell('pulled', player.id, player.body)
    this.sim.capture(player, 'caught', 'crowd')
  }

  private disturb({ speed, body }: Player) {
    const reach = speed > SPEED.walk + 0.7 ? CROWD.wake.run : CROWD.wake.touch
    for (const runner of this.runners) if (runner.awake === 0 && gap(this.runnerBody(runner), body) < reach) this.wake(runner)
  }

  private haul(player: Player, count: number, dt: number) {
    if (count < CROWD.haul.least) return
    const here = nearestCell(player.body.floor, player.body.x, player.body.z)
    if (!covers(here) || this.home.from(here) <= PERSONAL) return
    const steps = findSteps(here, this.ways)
    let next = here
    for (let i = 0; i < steps; i++) if (covers(stepTo[i]) && this.home.from(stepTo[i]) < this.home.from(next)) next = stepTo[i]
    const goal = cellCenter(next)
    if (goal.floor !== player.body.floor) return void (player.body = goal)
    const share = approach(dt, CROWD.haul.speed / SIZE)
    player.body = { floor: goal.floor, x: player.body.x + (goal.x - player.body.x) * share, z: player.body.z + (goal.z - player.body.z) * share }
  }

  letGo() {
    for (const player of this.sim.players.values()) Object.assign(player, { held: false, clung: 0 })
  }

  private tell(act: 'rush' | 'grab' | 'pulled' | 'woke' | 'broke', player: string | null, { floor, x, z }: Body) {
    this.sim.emit({ type: 'crowd', act, player, floor, x, z })
  }

  view() {
    return this.pack
  }
}

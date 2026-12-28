import { EXIT, MACHINES, NEST, descents, doors, isUnderground, stairAt, stairMouth } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { Flow } from '../../shared/map/flow.ts'
import { cellCenter, findSteps, nearestCell, stepTo, walkableLine } from '../../shared/map/grid.ts'
import { findPath, isOpenOn } from '../../shared/map/nav.ts'
import { bearing, closest, wrapAngle } from '../../shared/common/math.ts'
import { Coursework } from '../../shared/objectives/assignment.ts'
import { GRADING_HALL, marks } from '../../shared/objectives/grades.ts'
import { Grading } from '../../shared/objectives/grading.ts'
import { Lecture } from '../../shared/objectives/lecture.ts'
import { inRoom } from '../../shared/objectives/objective.ts'
import { isBottleNight, nightOn } from '../../shared/game/nights.ts'
import { BAG_SIZE, BREAKER, EYE_STANDING, GRADING, MAX_PLAYERS, PLAYER_RADIUS, REACH, SPEED, TRAP, VISIT, type Item, hasRoom, isBottle, itemSpots, getPace } from '../../shared/game/rules.ts'
import { roomAt } from '../../shared/map/building.ts'
import { type Figure, readPack } from '../../shared/monster/pack.ts'
import { fights } from '../../shared/objectives/fights.ts'
import { soothe } from './nursery.ts'
import { CLASS_NIGHT, SURGEON_NIGHT } from './nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import { PUB, pubSwitches } from '../../shared/objectives/pubPlaces.ts'
import { type PlacedKind, ahead, siteRooms, standAt } from '../../shared/objectives/sites.ts'
import { type CrowdView, type GameEvent, type ObjectiveView, type SiteView, canBeHelped, canDrink, finaleStages, grades as gradeLetters } from '../../shared/game/state.ts'
import type { Body } from '../../shared/map/world.ts'
import { inFrontOfMachine, jumpOnto } from './bot.ts'

const STEP = 0.1
const WALK = 3.2
const RUN = 4.6
const FEAR = 9
const DANGER = 20
const REACTION_SECONDS = 0.45
const TURN_SECONDS = 0.8
const ANSWER_DELAY = 5
const AIM_ERROR = 0.2
const DARK_SECONDS = 9
const GUARD_ROBOT_GAP = 12
const GUARD_ROBOT_CLOSE = 5
const THROW_RANGE = 6
const CORNERED = 1.3
const SEARCH_STRIDE = 37
const CLOSE = 2.4
const MASH_SECONDS = 0.4
const TURN = 3.5
const BEHIND_CELLS = 6
const posts: readonly Body[] = [{ floor: 0, x: 116.8, z: 17 }, { floor: 0, x: 118.5, z: 8.6 }, { floor: 1, x: 114.5, z: 16 }]
const isOverlooked = (trap: number, player: string) => (trap * 7 + player.charCodeAt(1) * 3) % 5 < 2
const isRestless = (stare: number, player: string) => (stare * 7 + player.charCodeAt(1) * 3) % 10 < 2
const isFlustered = (opening: number, player: string) => (opening * 7 + player.charCodeAt(1) * 3) % 10 < 5

export const teamSizes = Array.from({ length: MAX_PLAYERS }, (_, index) => index + 1)
export const smallTeams = teamSizes.slice(0, 4)
export const largeTeams = teamSizes.slice(4)
export const siteKinds = Object.keys(siteRooms) as PlacedKind[]

type Goal = { key: string; at: Body; near: number; arrive: () => void }
type Foe = { isSurgeon: boolean; body: Body; target: string | null; isPresent: boolean; isChasing: boolean; sees: (player: Player) => boolean }
type Walk = { key: string; barriers: string; path: Body[]; index: number; stalled: number; last: Body }

const home = new Flow(() => true)
home.aim([{ floor: 0, x: 131.2, z: 9.3 }], { doorPenalty: () => 0, canScale: true })

function behind(figure: Body) {
  let index = nearestCell(figure.floor, figure.x, figure.z)
  for (let step = 0; step < BEHIND_CELLS; step++) {
    const count = findSteps(index, { doorPenalty: () => 0 })
    for (const next of stepTo.slice(0, count)) if (home.from(next) > home.from(index)) index = next
  }
  return cellCenter(index)
}

const isLocked = (site: SiteView, { kind }: ObjectiveView) => kind === 'code' && (site.state === 'waiting' || site.state === 'denied')
const gap = (a: Body, b: Body) => Math.abs(a.floor - b.floor) * 40 + Math.hypot(a.x - b.x, a.z - b.z)


function footing(body: Body): Body {
  const stair = stairAt(body.floor, body.x, body.z)
  if (!stair || stair.isSpiral) return body
  return { floor: body.floor, ...stairMouth(stair, body.floor, 0.6) }
}

export class Team {
  readonly events: GameEvent[] = []
  readonly idle = new Set<string>()
  readonly deaf = new Set<string>()
  readonly lit = new Set<string>()
  readonly sneaking = new Set<string>()
  readonly sim: Simulation
  choice: number
  private readonly walks = new Map<string, Walk>()
  private readonly shunned = new Map<string, number>()
  private readonly refused = new Map<string, { route: string; until: number }>()
  private readonly spottedAt = new Map<string, number>()
  private sightings = 0
  private readonly open: readonly Body[]
  private readonly searched = new Map<string, number>()
  private heard: string | null = null
  private exposedFor = 0
  private outFor = 0
  private openings = 0
  private stares = 0

  constructor(sim: Simulation) {
    this.sim = sim
    this.choice = sim.players.size % VISIT.spots.length
    this.open = itemSpots.filter((spot) => isOpenOn(sim.night, spot))
  }

  play(seconds: number, until: () => boolean = () => false) {
    for (let time = 0; time < seconds && this.sim.phase === 'playing' && !until(); time += STEP) {
      this.listen()
      if (this.sim.surgeon.isExposed && this.exposedFor === 0) this.openings++
      this.exposedFor = this.sim.surgeon.isExposed ? this.exposedFor + STEP : 0
      this.outFor = this.sim.monster.state === 'absent' ? 0 : this.outFor + STEP
      this.takeTurns()
      this.sim.update(STEP)
      for (const event of this.sim.drain()) this.remember(event)
    }
  }

  private takeTurns() {
    for (const player of this.sim.standing()) if (!this.idle.has(player.id)) this.act(player)
    for (const player of this.sim.unharmed()) if (isUnderground(player.body) && !this.idle.has(player.id)) this.pursue(player, this.wayOut(player) ?? this.exit(player))
    for (const player of this.sim.players.values()) if (canDrink(player) && !this.idle.has(player.id)) this.sim.act(player.id, { type: 'drink' })
  }

  private remember(event: GameEvent) {
    this.events.push(event)
    if (event.type === 'lecturer' && event.act === 'stare') this.stares++
    if (event.type !== 'guardRobot' || event.act !== 'spotted' || !event.player) return
    this.spottedAt.set(event.player, this.sim.time + (isFlustered(this.sightings++, event.player) ? DARK_SECONDS : REACTION_SECONDS))
  }

  private viewObjective(viewer?: string) {
    return this.sim.phase === 'playing' ? this.sim.objectives.view(viewer) : null
  }

  private listen() {
    if (this.viewObjective()?.kind !== 'code') {
      this.heard = null
      return
    }
    for (const player of this.sim.standing()) this.heard = this.viewObjective(player.id)?.code ?? this.heard
  }

  private act(player: Player) {
    const scene = this.sim.finale?.view().scene
    if (scene?.kind === 'crowd') return this.herd(player)
    if (scene?.kind === 'toddler') return soothe(this, player, scene)
    if (scene?.kind === 'visit') return this.pursue(player, { key: 'choice', at: VISIT.spots[this.choice], near: VISIT.reach * 0.7, arrive: () => {} })
    if (player.seat) return this.watch(player)
    if (player.status === 'hidden') {
      if (!this.hunted(player, player.body)) this.sim.act(player.id, { type: 'unhide' })
      return
    }
    if (this.stage() === 'light') return this.shine(player)
    this.defend(player)
    if (this.handleTrap(player)) return
    const refuge = this.stage() === 'disarm' ? null : this.refuge(player)
    if (refuge && this.isLaden(player)) this.sim.act(player.id, { type: 'lower', yaw: player.yaw })
    const goal = refuge ?? this.avoidGuardRobot(player) ?? this.pickGoal(player)
    if (goal) this.pursue(player, goal)
  }

  private figures() {
    const scene = this.sim.finale?.view().scene
    return readPack(scene?.kind === 'crowd' ? scene.pack : '')
  }

  private findLeader(player: Player) {
    const team = this.sim.standing()
    const index = team.indexOf(player)
    const isOdd = index === team.length - 1 && index % 2 === 0
    return team[Math.max(0, index % 2 === 1 ? index - 1 : isOdd ? index - 2 : index)]
  }

  private herd(player: Player) {
    const figures = this.figures()
    if (this.sim.time % MASH_SECONDS < STEP && figures.some((figure) => figure.mode === 'cling' && gap(figure, player.body) < 0.6)) this.sim.act(player.id, { type: 'struggle' })
    if (player.held) return
    const goal = this.rescue(player) ?? this.herdGoal(player, figures)
    if (gap(player.body, goal.at) > goal.near) return this.walk(player, goal)
    goal.arrive()
    this.stride(player, player.body)
  }

  private herdGoal(player: Player, figures: (Figure & Body)[]): Goal {
    if (this.stage() === 'leave') return this.exit(player)
    const [battery] = this.sim.supplies.items.filter(({ id, kind }) => kind === 'battery' && !this.isShunned(`item${id}`)).sort((a, b) => gap(a, player.body) - gap(b, player.body))
    if (battery && player.battery < 0.3) return this.fetch(player, battery)
    const leader = this.findLeader(player)
    if (leader !== player) return { key: `with${leader.id}`, at: leader.body, near: CLOSE, arrive: () => {} }
    const loose = figures.filter((figure) => figure.mode !== 'cling' && roomAt(figure.floor, figure.x, figure.z)?.id !== 'canteen')
    const team = this.sim.standing()
    const rank = team.indexOf(player) / 2
    const isTaken = (figure: Body) => team.some((other) => other !== player && this.findLeader(other) === other && gap(other.body, figure) < Math.min(6, gap(player.body, figure)))
    const near = loose.sort((a, b) => Number(isTaken(a)) - Number(isTaken(b)) || gap(a, player.body) - gap(b, player.body))
    const { inside, wanted } = this.sim.finale!.view().scene as CrowdView
    const target = this.stage() === 'herd' || inside < wanted || (near[0] && gap(near[0], player.body) < 9) ? near[0] : null
    if (target) {
      const at = behind(target)
      return { key: `figure${Math.round(at.x)}/${Math.round(at.z)}`, at, near: 1, arrive: () => {} }
    }
    return { key: `post${rank}`, at: posts[rank % posts.length], near: 0.8, arrive: () => {} }
  }

  private aimAt(player: Player) {
    if (this.stage() === 'leave') return null
    const [near] = this.figures().filter((figure) => figure.mode !== 'cling' && gap(figure, player.body) < 9).sort((a, b) => gap(a, player.body) - gap(b, player.body))
    if (!near) return null
    const off = wrapAngle(bearing(player.body, near) - player.yaw)
    return player.yaw + Math.max(-TURN * STEP, Math.min(TURN * STEP, off))
  }

  pursue(player: Player, goal: Goal) {
    if (gap(player.body, goal.at) <= goal.near) return goal.arrive()
    this.walk(player, goal)
  }

  private watch(player: Player) {
    const { current } = this.sim.objectives
    const isNeeded = current instanceof Lecture && current.stage !== 'hunt' && !this.hunted(player, player.body)
    if (!isNeeded) return this.sim.act(player.id, { type: 'rise' })
    this.sim.applyInput(player.id, { ...player.body, yaw: bearing(player.body, current.hall), pitch: 0, crouched: false, height: 0, light: false })
  }

  private isLaden({ id }: Player) {
    return this.sim.objectives.current?.bearer === id
  }

  stage() {
    const finale = this.sim.finale?.view()
    return finale ? finaleStages[finale.foe][finale.stage] : null
  }

  private foe(player: Player): Foe {
    const drone = this.sim.drone.view()
    if (drone) return { isSurgeon: false, body: drone, target: drone.target, isPresent: true, isChasing: true, sees: (seen) => this.isInView(drone, seen) }
    const demon = this.demon()
    if (demon) return demon
    const professor = this.professor()
    if (professor?.isChasing) return professor
    const { night } = this.sim
    const foes = [...(nightOn(night).kind === 'surgeon' ? [] : [this.collector()]), ...(isBottleNight(night) ? [] : [this.butcher()])]
    const urgency = ({ isPresent, isChasing, target, body }: Foe) => (isPresent ? 0 : 2000) + (isChasing ? 0 : 1000) + (target === player.id ? 0 : 500) + gap(body, player.body)
    return foes.sort((a, b) => urgency(a) - urgency(b))[0]
  }

  private isInView(from: Body, { body }: Player) {
    return gap(from, body) < 20 && this.sim.world.clear(from.floor, from, body, EYE_STANDING)
  }

  private demon(): Foe | null {
    const demon = this.sim.possession.view()
    if (!demon) return null
    const nearest = [...this.sim.standing()].sort((a, b) => gap(a.body, demon) - gap(b.body, demon))[0]
    return { isSurgeon: false, body: demon, target: nearest?.id ?? null, isPresent: true, isChasing: demon.state === 'hunt', sees: (player) => this.isInView(demon, player) }
  }

  private professor(): Foe | null {
    const { lecturer } = this.sim
    const view = lecturer.isPresent ? lecturer.view() : null
    return view && { isSurgeon: false, body: view, target: view.target, isPresent: true, isChasing: lecturer.isHunting, sees: (player) => this.isInView(view, player) }
  }

  private collector(): Foe {
    const { monster } = this.sim
    return { isSurgeon: false, body: monster.body, target: monster.target, isPresent: monster.state !== 'absent', isChasing: monster.state === 'chase', sees: (player) => monster.sees(player) }
  }

  private butcher(): Foe {
    const { surgeon } = this.sim
    const { body } = surgeon
    return {
      isSurgeon: true,
      body,
      target: surgeon.view()?.target ?? null,
      isPresent: surgeon.state !== 'absent',
      isChasing: ['hunt', 'charge', 'attack'].includes(surgeon.state),
      sees: (player) => this.isInView(body, player),
    }
  }

  private handleTrap(player: Player) {
    const traps = this.sim.traps.view()
    const own = traps.find((trap) => trap.held === player.id)
    const captive = traps.find((trap) => trap.held !== null && gap(trap, player.body) < REACH * 0.9)
    const ahead = traps.find((trap) => trap.state === 'armed' && !isOverlooked(trap.id, player.id) && gap(trap, player.body) < TRAP.radius + 1)
    const trap = own ?? captive ?? (this.hunted(player, player.body) ? null : ahead)
    if (!trap) return false
    if (player.hold?.kind !== 'trap') this.sim.act(player.id, { type: 'hold', kind: 'trap', trap: trap.id })
    return player.hold !== null
  }

  private shine(player: Player) {
    const { monster, world } = this.sim
    if (this.outFor < TURN_SECONDS) return
    const distance = gap(player.body, monster.body)
    if (distance > 9 || !world.clear(player.body.floor, player.body, monster.body, 1.4)) return this.walk(player, { key: 'foe', at: monster.body, near: 8, arrive: () => {} })
    const yaw = Math.atan2(monster.body.x - player.body.x, monster.body.z - player.body.z)
    const step = distance < 6 ? WALK * STEP : 0
    const next = world.move(player.body, -Math.sin(yaw) * step, -Math.cos(yaw) * step, PLAYER_RADIUS)
    this.sim.applyInput(player.id, { ...next, yaw, pitch: 0, crouched: false, height: jumpOnto(player.body, next), light: true })
  }

  private leaveCage(player: Player, objective: ObjectiveView): Goal | null {
    const [phone] = objective.sites
    if (phone.state !== 'engaged') return null
    const spot = lockers
      .filter((locker) => !inRoom(locker, phone) && !this.isShunned(`locker${locker.id}`))
      .sort((a, b) => gap(a, player.body) - gap(b, player.body))[0]
    return this.enterLocker(player, spot)
  }

  private defend(player: Player) {
    const { world } = this.sim
    const isBaited = this.sim.finale?.view().vulnerable && this.stage() === 'bait'
    const { body, isChasing, isSurgeon } = isBaited ? { ...this.collector(), isChasing: true } : this.foe(player)
    const isTimely = !isSurgeon || (this.exposedFor > REACTION_SECONDS && !isFlustered(this.openings, player.id) && gap(player.body, body) < THROW_RANGE)
    if (!isChasing || !isTimely || !player.bag.some(isBottle) || gap(player.body, body) > FEAR) return
    if (!world.clear(player.body.floor, player.body, body, 1.4)) return
    this.sim.act(player.id, { type: 'throw', yaw: Math.atan2(body.x - player.body.x, body.z - player.body.z) + (!isSurgeon && !this.sim.drone.isFlying ? 0 : AIM_ERROR * Math.sin(this.sim.time * 37)), pitch: 0 })
  }

  private hunted(player: Player, body: Body) {
    if (this.stage() === 'choice') return false
    const foe = this.foe(player)
    if (this.sim.possession.isActive) return player.status === 'hidden' || !this.isFreeToHelp(foe.body)
    return (foe.isChasing || (player.status === 'hidden' && foe.isPresent)) && gap(body, foe.body) < (player.status === 'hidden' ? FEAR : DANGER) && !this.sim.world.barred(body, foe.body)
  }

  private isDark(player: Player) {
    const since = this.sim.time - (this.spottedAt.get(player.id) ?? Infinity)
    return since >= 0 && since < DARK_SECONDS
  }

  private isCornered(player: Player) {
    const guardRobot = this.sim.guardRobot.view()
    return guardRobot !== null && this.isDark(player) && gap(player.body, guardRobot) < GUARD_ROBOT_CLOSE
  }

  private avoidGuardRobot(player: Player): Goal | null {
    const guardRobot = this.sim.guardRobot.view()
    if (!guardRobot || !this.isDark(player) || gap(player.body, guardRobot) > GUARD_ROBOT_GAP) return null
    const spot = lockers
      .filter((locker) => gap(guardRobot, locker) > GUARD_ROBOT_GAP && !this.isShunned(`avoid${locker.id}`))
      .sort((a, b) => gap(player.body, a) - gap(guardRobot, a) - gap(player.body, b) + gap(guardRobot, b))[0]
    return spot ? { key: `avoid${spot.id}`, at: standAt(spot), near: 1, arrive: () => {} } : null
  }

  private isFreeToHelp(foe: Body) {
    return [...this.sim.players.values()].some(({ status, body }) => status === 'downed' && gap(body, foe) > DANGER)
  }

  private refuge(player: Player): Goal | null {
    const foe = this.foe(player)
    if (this.stage() === 'bait' && !foe.isSurgeon && player.bag.some(isBottle)) return null
    if (!this.hunted(player, player.body) || (!this.sim.possession.isActive && foe.target !== player.id && gap(player.body, foe.body) > FEAR)) return null
    const spot = lockers
      .map((locker) => ({ locker, cost: gap(player.body, locker) - gap(foe.body, locker) * 0.7 }))
      .filter(({ locker }) => gap(foe.body, locker) > 6 && !this.isShunned(`locker${locker.id}`))
      .sort((a, b) => a.cost - b.cost)[0]?.locker
    if (!spot) return null
    return this.enterLocker(player, spot)
  }

  private enterLocker(player: Player, spot: (typeof lockers)[number]): Goal {
    const at = { floor: spot.floor, x: spot.x + Math.sin(spot.yaw) * 0.8, z: spot.z + Math.cos(spot.yaw) * 0.8 }
    const arrive = () => {
      if (this.foe(player).sees(player)) this.shunned.set(`locker${spot.id}`, this.sim.time + 6)
      else this.sim.act(player.id, { type: 'locker', id: spot.id })
    }
    return { key: `locker${spot.id}`, at, near: 1, arrive }
  }

  private hold(player: Player, kind: 'machine' | 'breaker') {
    if (player.hold?.kind !== kind) this.sim.act(player.id, { type: 'hold', kind })
  }

  private pickGoal(player: Player): Goal | null {
    const { sim } = this
    const captive = sim.standing().find((other) => other.held && other !== player)
    if (captive) return { key: `free${captive.id}`, at: captive.body, near: 1.2, arrive: () => {} }
    const rescue = this.rescue(player)
    if (rescue) return rescue
    if (player.bag.includes('last')) return { key: 'nest', at: NEST, near: 1.6, arrive: () => sim.act(player.id, { type: 'nest' }) }
    const wayOut = this.wayOut(player)
    if (wayOut) return wayOut
    const objective = this.viewObjective(player.id)
    const duty = objective && !this.deaf.has(player.id) ? this.duty(player, objective) : null
    if (duty) return duty
    if (nightOn(sim.night).kind === 'surgeon') return this.gather(player)
    if (objective?.kind === 'cage') return this.leaveCage(player, objective)
    if (this.stage() === 'bait' && player.bag.some(isBottle)) return { key: 'bait', at: sim.monster.body, near: 5, arrive: () => {} }
    if (!isBottleNight(sim.night)) return this.gather(player)
    const last = sim.supplies.items.find((item) => item.kind === 'last')
    return last ? this.fetch(player, last) : this.collect(player, objective)
  }

  private wayOut(player: Player): Goal | null {
    const { sim } = this
    const key = sim.supplies.items.find((item) => item.kind === 'key')
    if (key && this.porter(sim.unharmed(), `item${key.id}`, key) === player) return this.fetch(player, key)
    return sim.exitOpen || player.bag.includes('key') ? this.exit(player) : null
  }

  exit(player: Player): Goal {
    return { key: 'exit', at: EXIT, near: 1.8, arrive: () => this.sim.act(player.id, { type: 'exit' }) }
  }

  private collect(player: Player, objective: ObjectiveView | null): Goal | null {
    const { sim } = this
    const bottles = player.bag.filter(isBottle).length
    const carried = sim.standing().reduce((sum, other) => sum + other.bag.filter(isBottle).length, 0)
    const enough = sim.deposited + carried >= sim.quota
    const item = bottles >= BAG_SIZE || (enough && bottles > 0) ? null : this.nextItem(player, objective)
    if (item) return this.fetch(player, item)
    if (!sim.powered) return { key: 'breaker', at: { floor: BREAKER.floor, x: BREAKER.x, z: BREAKER.z + 0.7 }, near: 1.5, arrive: () => this.hold(player, 'breaker') }
    if (bottles === 0) return sim.supplies.items.some(({ kind }) => isBottle(kind)) ? null : this.search(player)
    if (this.isSpare(player)) return { key: 'wait', at: EXIT, near: 1.8, arrive: () => {} }
    const machine = this.nearestMachine(player)
    return { key: `machine${machine}`, at: inFrontOfMachine(machine), near: 0.7, arrive: () => this.hold(player, 'machine') }
  }

  private nearestMachine({ body, deliveries }: Player) {
    return deliveries.toSorted((a, b) => gap(body, MACHINES[a]) - gap(body, MACHINES[b]))[0]
  }

  private isSpare(player: Player) {
    const { sim } = this
    const walk = (carrier: Player) => gap(carrier.body, MACHINES[this.nearestMachine(carrier)])
    const carriers = sim.standing().filter(({ id, bag }) => !this.idle.has(id) && bag.some(isBottle)).sort((a, b) => walk(a) - walk(b))
    const ahead = carriers.slice(0, carriers.indexOf(player))
    return sim.deposited + ahead.reduce((sum, { bag }) => sum + bag.filter(isBottle).length, 0) >= sim.quota
  }

  private search(player: Player): Goal {
    const turn = this.searched.get(player.id) ?? player.id.charCodeAt(1)
    const key = `search${turn}`
    const arrive = () => void this.searched.set(player.id, turn + 1)
    if (this.isShunned(key)) arrive()
    return { key, at: this.open[(turn * SEARCH_STRIDE) % this.open.length], near: 1.9, arrive }
  }

  private gather(player: Player): Goal | null {
    const item = player.bag.some(isBottle) ? null : this.nextItem(player, null)
    return item ? this.fetch(player, item) : null
  }

  rescue(player: Player): Goal | null {
    const downed = [...this.sim.players.values()].find((other) => canBeHelped(other, this.sim.night) && !this.isShunned(`revive${other.id}`))
    if (!downed) return null
    const able = this.sim.standing().filter((other) => !this.idle.has(other.id))
    const closest = able.sort((a, b) => gap(a.body, downed.body) - gap(b.body, downed.body))[0]
    if (closest !== player) return null
    const arrive = () => {
      if (player.hold?.kind !== 'revive') this.sim.act(player.id, { type: 'hold', kind: 'revive', player: downed.id })
    }
    return { key: `revive${downed.id}`, at: downed.body, near: 1.4, arrive }
  }

  private answerRoll(player: Player, { sites: [register], roll }: ObjectiveView): Goal {
    const arrive = () => {
      if (!roll?.isOpen && register.holder === null) this.sim.act(player.id, { type: 'hold', kind: 'objective', site: register.id })
    }
    return { key: `site${register.id}`, at: standAt(register), near: 0.5, arrive }
  }

  private lightPub(player: Player, { sites, pub }: ObjectiveView): Goal {
    const measureRoom = (spot: Body) => Math.min(...pub!.risen.map((riser) => gap(riser, spot)))
    const free = sites.filter((site) => site.state !== 'done' && (site.holder ?? player.id) === player.id && measureRoom(standAt(site)) > CORNERED)
    const site = closest(free, (entry) => gap(entry, player.body))
    const refuge = standAt(closest(pubSwitches, (entry) => -measureRoom(entry))!)
    const arrive = () => {
      if (site && player.hold?.kind !== 'objective') this.sim.act(player.id, { type: 'hold', kind: 'objective', site: site.id })
    }
    return { key: site ? `site${site.id}` : `refuge${refuge.x}`, at: site ? standAt(site) : refuge, near: 0.5, arrive }
  }

  private createHandInGoal(player: Player, { sites, assignment }: ObjectiveView): Goal | null {
    const { current } = this.sim.objectives
    if (!assignment || !(current instanceof Coursework) || assignment.stage === 'hunt') return null
    if (assignment.stage === 'board') {
      const isCalled = assignment.called === player.id
      const reply = () => this.sim.act(player.id, { type: 'reply', choice: current.question!.answer })
      return isCalled ? { key: 'board', at: ahead({ ...current.hall, yaw: current.hall.yaw + Math.PI }, 1.6), near: 0.8, arrive: reply } : null
    }
    const tray = sites.at(-1)!
    const isWaiting = assignment.missing.length > 0 || tray.assigned !== player.id
    const hold = () => {
      if (!isWaiting && player.hold?.kind !== 'objective') this.sim.act(player.id, { type: 'hold', kind: 'objective', site: tray.id })
    }
    const spot = isWaiting ? current.hall.seats[Number(player.id.slice(1))].stand : standAt(tray)
    return { key: `tray${isWaiting}`, at: spot, near: 0.6, arrive: hold }
  }

  private sitExam(player: Player, { sites: [protocol], grades }: ObjectiveView): Goal | null {
    const { current } = this.sim.objectives
    if (!grades || !(current instanceof Grading)) return null
    if (grades.called === player.id) this.answerGrade(player, current)
    if (grades.called) return { key: 'still', at: player.body, near: 1, arrive: () => {} }
    const own = current.book.getGrade(player)
    const spot = marks.find(({ grade }) => grade === own) ?? marks[Number(player.id.slice(1)) % marks.length]
    const canSign = grades.isOpen && grades.missing.length === 0 && protocol.state === 'idle' && player === this.ableToHelp()[0]
    const arrive = () => {
      if (canSign && player.hold?.kind !== 'objective') this.sim.act(player.id, { type: 'hold', kind: 'objective', site: protocol.id })
    }
    return { key: `mark${spot.grade}`, at: { floor: GRADING_HALL.floor, x: spot.x, z: spot.z }, near: 0.3, arrive }
  }

  private answerGrade(player: Player, { book, examiner }: Grading) {
    if (examiner.call!.left < GRADING.answerSeconds - ANSWER_DELAY) this.sim.act(player.id, { type: 'reply', choice: gradeLetters.indexOf(book.getGrade(player)!) })
  }

  private duty(player: Player, objective: ObjectiveView): Goal | null {
    if (objective.grades) return this.sitExam(player, objective)
    if (objective.kind === 'rollcall') return this.answerRoll(player, objective)
    if (objective.pub?.stage === 'guests' && inRoom(player.body, PUB)) return this.lightPub(player, objective)
    if (objective.assignment && objective.assignment.stage !== 'search') return this.createHandInGoal(player, objective)
    const site = objective.sites.find((entry) => entry.assigned === player.id) ?? this.abandoned(player, objective) ?? this.findLock(player, objective)
    if (!site || site.state === 'done') return null
    const arrive = () => {
      if (isLocked(site, objective)) {
        if (this.heard && site.state !== 'denied') this.sim.act(player.id, { type: 'code', site: site.id, digits: this.heard })
      } else if (player.hold?.kind !== 'objective') this.sim.act(player.id, { type: 'hold', kind: 'objective', site: site.id })
    }
    if (site.kind === 'load') return { key: `site${site.id}`, at: site, near: 0.9, arrive }
    if (site.kind === 'seat') return { key: `site${site.id}`, at: site, near: REACH * 0.9, arrive }
    return { key: `site${site.id}`, at: standAt(site), near: 0.5, arrive }
  }

  private ableToHelp() {
    return this.sim.standing().filter(({ id }) => !this.idle.has(id) && !this.deaf.has(id))
  }

  private abandoned(player: Player, { sites }: ObjectiveView) {
    const load = sites.find((site) => site.kind === 'load' && site.state !== 'engaged')
    const able = this.ableToHelp()
    if (!load || able.length === 0) return undefined
    return this.porter(able, `site${load.id}`, load) === player ? load : undefined
  }

  private findLock(player: Player, objective: ObjectiveView) {
    const site = objective.sites.find((entry) => isLocked(entry, objective))
    return site && this.ableToHelp().sort((a, b) => gap(a.body, site) - gap(b.body, site))[0] === player ? site : undefined
  }

  private nextItem(player: Player, objective: ObjectiveView | null) {
    const phone = objective?.kind === 'call' ? objective.sites[0] : null
    const taken = new Set([...this.walks].filter(([id]) => id !== player.id).map(([, walk]) => walk.key))
    const current = this.walks.get(player.id)?.key
    return this.sim.supplies.items
      .filter((item) => this.wants(player, item) && !this.isShunned(`item${item.id}`) && !taken.has(`item${item.id}`) && !(phone && gap(phone, item) < 14))
      .map((item) => ({ item, cost: `item${item.id}` === current ? 0 : gap(player.body, item) }))
      .sort((a, b) => a.cost - b.cost)[0]?.item
  }

  private wants({ bag }: Player, { kind }: Item) {
    return isBottle(kind) || (kind === 'drink' && this.sim.night < SURGEON_NIGHT && hasRoom(bag, kind))
  }

  private fetch(player: Player, item: Body & { id: number }): Goal {
    return { key: `item${item.id}`, at: item, near: 1.9, arrive: () => this.sim.act(player.id, { type: 'item', id: item.id }) }
  }

  private porter(able: readonly Player[], key: string, place: Body) {
    return able.find(({ id }) => this.walks.get(id)?.key === key) ?? able.toSorted((a, b) => gap(a.body, place) - gap(b.body, place))[0]
  }

  private isShunned(key: string) {
    return (this.shunned.get(key) ?? 0) > this.sim.time
  }

  private closedBetween(from: Body, to: Body) {
    const isGoingUnder = isUnderground(from) || isUnderground(to) || descents.some((door) => gap(doors[door], from) < 1)
    return (door: number) => (this.sim.world.doorLocked[door] || (descents.includes(door) && !isGoingUnder) ? Infinity : 0)
  }

  private walk(player: Player, goal: Goal) {
    const { sim } = this
    const { doorLocked, shutters } = sim.world
    const barriers = `${doorLocked.map(Number).join('')}${shutters.length}`
    const route = `${goal.key} ${barriers}`
    const refusal = this.refused.get(player.id)
    if (refusal?.route === route && refusal.until > sim.time) return
    let walk = this.walks.get(player.id)
    if (!walk || walk.key !== goal.key || walk.barriers !== barriers || walk.stalled > 2 || gap(walk.path.at(-1)!, goal.at) > 2.5) {
      const path = findPath(footing(player.body), goal.at, { doorPenalty: this.closedBetween(player.body, goal.at), shutters })
      if (!path) {
        this.shunned.set(goal.key, sim.time + 15)
        this.refused.set(player.id, { route, until: sim.time + 2 })
        this.walks.delete(player.id)
        return
      }
      walk = { key: goal.key, barriers, path, index: 0, stalled: 0, last: player.body }
      this.walks.set(player.id, walk)
    }
    const { path } = walk
    const { floor, x, z } = player.body
    const reached = (node: Body) => node.floor === floor && Math.hypot(node.x - x, node.z - z) < 0.35
    for (let ahead = Math.min(path.length, walk.index + 8) - 1; ahead >= walk.index; ahead--) if (reached(path[ahead])) walk.index = ahead + 1
    if (walk.index >= path.length) walk.index = path.length - 1
    while (walk.index + 1 < path.length && path[walk.index + 1].floor === floor && walkableLine(floor, player.body, path[walk.index + 1])) walk.index++
    const door = doors.find((entry) => entry.floor === floor && !sim.world.doorOpen[entry.id] && !doorLocked[entry.id] && Math.hypot(entry.x - x, entry.z - z) < 1.1)
    if (door) sim.act(player.id, { type: 'door', id: door.id })
    this.stride(player, path[walk.index])
    walk.stalled = gap(walk.last, player.body) > 0.4 ? 0 : walk.stalled + STEP
    if (walk.stalled === 0) walk.last = player.body
  }

  private isWatched({ id, body }: Player) {
    const objective = this.viewObjective()
    if (objective?.grades) return this.sim.lecturer.state === 'stare' && !isRestless(this.stares, id)
    return objective?.pub?.isWatching === true && inRoom(body, PUB)
  }

  private isCrouching(player: Player) {
    const isLeaving = this.stage() === 'leave' && !this.figures().some(({ mode }) => mode === 'chase')
    return isLeaving || this.stage() === 'sneak' || this.sneaking.has(player.id) || this.isWatched(player)
  }

  private stride(player: Player, target: Body) {
    const { sim } = this
    const dx = target.x - player.body.x
    const dz = target.z - player.body.z
    const distance = Math.hypot(dx, dz)
    const aim = this.aimAt(player)
    if (distance < 1e-3 && aim === null) return
    const isLaden = this.isLaden(player)
    const crouched = this.isCrouching(player)
    const pace = !isLaden && (this.hunted(player, player.body) || this.isCornered(player)) ? RUN : WALK
    const step = Math.min(distance, (crouched ? SPEED.crouch : pace) * getPace({ held: player.held, wounded: player.wounded > 0, drugged: player.drugged > 0, laden: isLaden }) * STEP)
    const next = sim.world.move(player.body, (dx / (distance || 1)) * step, (dz / (distance || 1)) * step, PLAYER_RADIUS)
    const isAtWire = sim.traps.view().some((trap) => trap.kind === 'wire' && trap.state === 'armed' && !isOverlooked(trap.id, player.id) && gap(trap, player.body) < TRAP.wireHalfWidth)
    sim.applyInput(player.id, { ...next, yaw: aim ?? Math.atan2(dx, dz), pitch: 0, crouched, height: isAtWire ? TRAP.wireHeight * 1.5 : jumpOnto(player.body, next), light: aim !== null || this.lit.has(player.id) || (sim.guardRobot.view() !== null && !this.isDark(player)) })
  }
}

export function teamAgainst(foe: keyof typeof finaleStages, size: number, seed: number) {
  const { sim, team } = createTeam(size, seed, CLASS_NIGHT)
  sim.finale = fights[foe](sim)
  return { sim, team }
}

export function createTeam(size: number, seed: number, night: number) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `P${index}`)
  sim.startNight(night)
  return { sim, team: new Team(sim) }
}

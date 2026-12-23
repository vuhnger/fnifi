import { type Door, type Floor, type Rect, type Room, doors, roomAt, roomById, rooms } from './building.ts'
import { type Prop, props } from './furniture.ts'
import { type PathCost, distancesFrom, findPath, isWalkable, walkableLine } from './nav.ts'
import { type Rng, between, createRng, pick, shuffled } from './rng.ts'
import type { MonsterState } from './state.ts'
import { type Body, type Point, type Shutter, type World, crosses } from './world.ts'

type Surroundings = Pick<World, 'clear' | 'shutters'>

export const oddityKinds = ['lecture', 'robot', 'printer', 'coffee', 'lift', 'projector', 'chairs', 'sleeper', 'steps'] as const
export type OddityKind = (typeof oddityKinds)[number]
export type OddityPhase = 'murmur' | 'turn' | 'dark' | 'roll' | 'notice' | 'speak' | 'off' | 'wake' | 'run' | 'rest' | 'open' | 'close' | 'still' | 'follow'
export type OddityCue =
  | 'lecture-voice' | 'lecture-turn' | 'lecture-dark' | 'lecture-fade'
  | 'robot-start' | 'robot-stop' | 'robot-speak' | 'robot-resume' | 'robot-off'
  | 'printer-wake' | 'printer-run' | 'printer-stop'
  | 'coffee-grind' | 'coffee-drip'
  | 'lift-arrive' | 'lift-open' | 'lift-close'
  | 'projector-on' | 'projector-off'
  | 'chairs-scrape' | 'sleeper-breath' | 'sleeper-gone'
  | 'step' | 'step-late'

export type OddityView = Body & { id: number; kind: OddityKind; yaw: number; phase: OddityPhase; progress: number; variant: number; line?: number }
export type OddityEvent = Body & { type: 'oddity'; kind: OddityKind; cue: OddityCue; line?: number }
export type OddityPlayer = Body & { id: string; yaw: number; light: boolean }
export type OddityContext = { elapsed: number; powered: boolean; players: readonly OddityPlayer[]; monster: (Body & { state: MonsterState }) | null }
export type Seat = Point & { yaw: number }

export const ROBOT_TRAIL = 1
export const ROBOT_SCARF = 2
export const ROBOT_SPEED = 1.15
export const CHASE_QUIET = 25
export const robotLines = ['GULVET ER VÅTT AV DEG', 'VENNLIGST SLUTT Å PUSTE', 'JEG HAR VASKET BORT DE ANDRE', 'HAR DU PANT', 'HAN ER RETT BAK MEG', 'FEIL 1423 FOR MANGE STUDENTER'] as const

const TURN_RATE = 1.7
const NOTICE_RANGE = 4.6
const STRIDE = 0.78
const LOOK_EVERY = 0.2
const PLAN_EVERY = 0.5
const ROUTE_EVERY = 0.6
const WIDEN_AFTER = 16
const EARSHOT = 18
const LECTURE_END = 150
const POWERED = new Set<OddityKind>(['printer', 'coffee', 'lift', 'projector'])
const ROBOT_FLOORS = new Set<Room['kind']>(['corridor', 'lounge', 'canteen', 'wardrobe'])

type Big = 'lecture' | 'robot'
type Small = Exclude<OddityKind, Big>
type NightPlan = { big: Big[]; small: Small[]; smallGap: [number, number]; spacing: number; lure: number; robotVariants: number[] }

const calm: Small[] = ['printer', 'coffee', 'lift', 'projector']
const strange: Small[] = [...calm, 'steps', 'chairs']
const uncanny: Small[] = [...strange, 'sleeper', 'steps', 'sleeper']
export const oddityNights: NightPlan[] = [
  { big: ['robot', 'lecture'], small: calm, smallGap: [55, 80], spacing: 15, lure: 0.1, robotVariants: [0] },
  { big: ['lecture', 'robot', 'lecture'], small: strange, smallGap: [44, 66], spacing: 13, lure: 0.15, robotVariants: [0] },
  { big: ['robot', 'lecture', 'robot', 'lecture'], small: uncanny, smallGap: [36, 56], spacing: 11, lure: 0.2, robotVariants: [0, ROBOT_TRAIL] },
  { big: ['lecture', 'robot', 'lecture', 'robot'], small: uncanny, smallGap: [30, 46], spacing: 10, lure: 0.25, robotVariants: [ROBOT_TRAIL, ROBOT_SCARF] },
  { big: ['lecture', 'robot', 'lecture', 'robot', 'lecture'], small: uncanny, smallGap: [24, 40], spacing: 9, lure: 0.3, robotVariants: [ROBOT_SCARF, ROBOT_TRAIL | ROBOT_SCARF] },
]

type Site = Body & { yaw: number; room: string; variant: number }
type Oddity = Site & {
  id: number
  kind: OddityKind
  phase: OddityPhase
  age: number
  span: number
  life: number
  limit: number
  done: boolean
  seen: number
  unseen: number
  line: number
  seats: Seat[]
  lit: number
  path: Body[]
  step: number
  deaf: number
  pause: number
  follows: string
  trail: Body[]
  walked: number
  still: number
  owed: number[]
  stops: number
}

const isBig = (kind: OddityKind): kind is Big => kind === 'lecture' || kind === 'robot'
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const heading = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z)
const round = (value: number) => Math.round(value * 100) / 100
const swing = (from: number, to: number) => {
  const turn = (to - from) % (Math.PI * 2)
  return turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn
}
const inFront = ({ x, z, yaw }: Point & { yaw: number }, side: number, distance: number): Point => ({
  x: x + Math.cos(yaw) * side + Math.sin(yaw) * distance,
  z: z - Math.sin(yaw) * side + Math.cos(yaw) * distance,
})

const inRoom = (room: string, floor: Floor, model: Prop['model']) => props.filter((prop) => prop.room === room && prop.floor === floor && prop.model === model)
const doorsOf = (floor: Floor, room: string) => doors.filter((door) => door.floor === floor && door.rooms.includes(room))
const lectureHalls = rooms.filter((room) => (room.kind === 'seminar' || room.kind === 'auditorium') && props.some((prop) => prop.room === room.id && prop.floor === room.floor && (prop.model === 'whiteboard' || prop.model === 'board')))

export function seatsOf(floor: Floor, room: string): Seat[] {
  const chairs = inRoom(room, floor, 'chair').map(({ x, z, yaw }) => ({ x, z, yaw }))
  const benches = inRoom(room, floor, 'seatRow').flatMap((row) => Array.from({ length: 5 }, (_, seat) => ({ ...inFront(row, seat * 0.64 - 1.28, 0.2), yaw: row.yaw + Math.PI })))
  return [...chairs, ...benches]
}

export function lectureSeats(floor: Floor, room: string, id: number): Seat[] {
  const rng = createRng(id * 7919 + room.length)
  const entrances = doorsOf(floor, room)
  const free = seatsOf(floor, room).filter((seat) => entrances.every((door) => gap(door, seat) > 2.8))
  return shuffled(rng, free).slice(0, Math.min(26, Math.ceil(free.length * 0.62)))
}

export function doorInto(floor: Floor, room: string): Door | null {
  const outward = (door: Door) => door.rooms.some((id) => id !== room && ['corridor', 'lounge'].includes(roomById(floor, id)?.kind))
  const entrances = doorsOf(floor, room)
  return entrances.find(outward) ?? entrances[0] ?? null
}

const siteOf = (prop: Prop, variant = 0): Site => ({ floor: prop.floor, x: prop.x, z: prop.z, yaw: prop.yaw, room: prop.room, variant })

function liftSites(): Site[] {
  return rooms.filter((room) => room.kind === 'shaft').map((room) => {
    const { x0, x1, z1 } = room.rects[0]
    const x = (x0 + x1) / 2
    const z = z1 + 0.12
    return { floor: room.floor, x, z, yaw: 0, room: roomAt(room.floor, x, z)?.id ?? room.id, variant: 0 }
  })
}

function boardSites(front: number): Site[] {
  return lectureHalls.flatMap((room) => {
    const board = inRoom(room.id, room.floor, 'board')[0] ?? inRoom(room.id, room.floor, 'whiteboard')[0]
    return board ? [{ floor: room.floor, ...inFront(board, 0, front), yaw: board.yaw, room: room.id, variant: 0 }] : []
  })
}

function chairSites(): Site[] {
  return lectureHalls.flatMap((room) => {
    const chairs = inRoom(room.id, room.floor, 'chair')
    const door = doorInto(room.floor, room.id)
    if (chairs.length < 8 || !door) return []
    const middle = chairs.reduce((best, chair) => {
      const spread = (from: Prop) => chairs.reduce((sum, other) => sum + gap(from, other), 0)
      return spread(chair) < spread(best) ? chair : best
    })
    return [{ floor: room.floor, x: middle.x, z: middle.z, yaw: heading(middle, door), room: room.id, variant: 0 }]
  })
}

const sites: Record<Exclude<Small, 'steps'> | 'lecture', Site[]> = {
  lecture: boardSites(0.62).map((site) => ({ ...site, yaw: site.yaw + Math.PI })),
  printer: props.filter((prop) => prop.model === 'printer').map((prop) => siteOf(prop)),
  coffee: rooms.flatMap((room) => inRoom(room.id, room.floor, 'kitchenCounter').slice(0, 1)).map((prop) => siteOf(prop)),
  lift: liftSites(),
  projector: boardSites(0.2).filter((site) => inRoom(site.room, site.floor, 'projector').length > 0),
  chairs: chairSites(),
  sleeper: [
    ...props.filter((prop) => prop.model === 'sofa' || prop.model === 'longSofa').map((prop) => siteOf(prop)),
    ...props.filter((prop) => prop.model === 'chair' && roomById(prop.floor, prop.room)?.kind === 'terminal').map((prop) => siteOf(prop, 1)),
  ],
}

function lattice({ x0, z0, x1, z1 }: Rect, floor: Floor): Body[] {
  const columns = Math.max(0, Math.floor((x1 - x0) / 2))
  const rows = Math.max(0, Math.floor((z1 - z0) / 1.2))
  return Array.from({ length: columns * rows }, (_, index) => ({ floor, x: x0 + 1 + (index % columns) * 2, z: z0 + 0.8 + Math.floor(index / columns) * 1.2 }))
}

const aisles = rooms
  .filter((room) => ROBOT_FLOORS.has(room.kind))
  .flatMap((room) => room.rects.flatMap((rect) => lattice(rect, room.floor)))
  .filter((body) => isWalkable(body) && ROBOT_FLOORS.has(roomAt(body.floor, body.x, body.z)?.kind ?? 'void'))

const rolling: PathCost = { doorPenalty: () => Infinity, stairs: false }

const connected = aisles.reduce<Body[][]>((groups, body) => {
  if (groups.some((group) => group.includes(body))) return groups
  const distance = distancesFrom(body, rolling)
  return [...groups, aisles.filter((other) => other.floor === body.floor && distance(other) < Infinity)]
}, [])

const groupNear = (from: Body) => connected.reduce<{ group: Body[]; distance: number }>((best, group) => {
  const distance = Math.min(...group.filter((body) => body.floor === from.floor && gap(body, from) < 6 && walkableLine(from.floor, from, body)).map((body) => gap(body, from)))
  return distance < best.distance ? { group, distance } : best
}, { group: [], distance: Infinity }).group

function clearRun(floor: Floor, a: Point, b: Point) {
  if (!walkableLine(floor, a, b)) return false
  const steps = Math.ceil(gap(a, b) / 0.05)
  const side = { x: (b.z - a.z) / (steps || 1), z: (a.x - b.x) / (steps || 1) }
  for (let step = 1; step < steps; step++) {
    const x = a.x + ((b.x - a.x) * step) / steps
    const z = a.z + ((b.z - a.z) * step) / steps
    if (![-2, 0, 2].every((offset) => isWalkable({ floor, x: x + side.x * offset, z: z + side.z * offset }))) return false
  }
  return true
}

const shuttered = (shutters: readonly Shutter[], floor: Floor, a: Point, b: Point) => shutters.some((shutter) => shutter.floor === floor && crosses(a, b, shutter))

function robotRoute(from: Body, to: Body, shutters: readonly Shutter[]): Body[] | null {
  const cells = findPath(from, to, { ...rolling, shutters })
  if (!cells || cells.length < 4 || cells.some((cell) => cell.floor !== from.floor)) return null
  const route: Body[] = []
  let anchor: Body = from
  for (let index = 1; index < cells.length; index++) {
    if (clearRun(from.floor, anchor, cells[index]) && !shuttered(shutters, from.floor, anchor, cells[index])) continue
    anchor = cells[index - 1]
    route.push(anchor)
  }
  route.push(cells[cells.length - 1])
  return route
}

export class Oddities {
  private readonly rng: Rng
  private readonly plan: NightPlan
  private readonly world: Surroundings
  private readonly active: Oddity[] = []
  private readonly bigQueue: { at: number; kind: Big }[]
  private readonly smallDeck: Small[] = []
  private smallAt: number
  private events: OddityEvent[] = []
  private lure: Body | null = null
  private readonly visited = new Set<string>()
  private readonly used = new Set<string>()
  private sinceChase = CHASE_QUIET
  private sinceStart = Infinity
  private untilPlan = 0
  private untilLook = 0
  private misses = 0
  private count = 0

  constructor(seed: number, night: number, world: Surroundings) {
    this.rng = createRng(seed * 31 + night * 6151)
    this.plan = oddityNights[Math.min(oddityNights.length, Math.max(1, night)) - 1]
    this.world = world
    const share = 420 / this.plan.big.length
    this.bigQueue = this.plan.big.map((kind, index) => ({ kind, at: 28 + share * index + between(this.rng, 0, share * 0.35) }))
    this.smallAt = between(this.rng, 14, this.plan.smallGap[0])
  }

  view(): OddityView[] {
    return this.active
      .filter((oddity) => oddity.kind !== 'steps')
      .map(({ id, kind, floor, x, z, yaw, phase, age, span, variant, line }) => {
        const view: OddityView = { id, kind, floor, x: round(x), z: round(z), yaw: round(yaw), phase, progress: round(Math.min(1, age / span)), variant }
        if (line >= 0) view.line = line
        return view
      })
  }

  drain(): OddityEvent[] {
    const events = this.events
    this.events = []
    return events
  }

  takeLure(): Body | null {
    const lure = this.lure
    this.lure = null
    return lure
  }

  update(dt: number, context: OddityContext) {
    const hunting = context.monster?.state === 'chase' || context.monster?.state === 'attack'
    this.sinceChase = hunting ? 0 : this.sinceChase + dt
    this.sinceStart += dt
    this.untilLook -= dt
    const look = this.untilLook <= 0
    if (look) {
      this.untilLook = LOOK_EVERY
      for (const player of context.players) this.visited.add(`${player.floor}${roomAt(player.floor, player.x, player.z)?.id}`)
    }
    for (const oddity of this.active) {
      oddity.age += dt
      oddity.life += dt
      oddity.deaf = Math.max(0, oddity.deaf - dt)
      if (look) this.observe(oddity, context.players)
      this.behave(oddity, dt, context, hunting)
    }
    for (let index = this.active.length - 1; index >= 0; index--) if (this.active[index].done) this.retire(index)
    this.untilPlan -= dt
    if (this.untilPlan > 0) return
    this.untilPlan = PLAN_EVERY
    this.schedule(context)
  }

  private retire(index: number) {
    const [{ kind, floor, x, z }] = this.active.splice(index, 1)
    if (kind !== 'steps' && this.rng() < this.plan.lure) this.lure = { floor, x, z }
  }

  private schedule(context: OddityContext) {
    if (this.sinceChase < CHASE_QUIET || this.sinceStart < this.plan.spacing || context.players.length === 0) return
    const next = this.bigQueue[0]
    if (next && context.elapsed >= next.at && !this.active.some(({ kind }) => isBig(kind)) && this.begin(next.kind, context)) {
      this.bigQueue.shift()
      return
    }
    if (context.elapsed < this.smallAt || this.active.filter(({ kind }) => !isBig(kind)).length >= 2) return
    const position = this.smallDeck.findIndex((kind) => !this.active.some((oddity) => oddity.kind === kind) && this.begin(kind, context))
    if (position < 0) {
      this.misses++
      if (this.smallDeck.length < this.plan.small.length) this.smallDeck.push(...shuffled(this.rng, this.plan.small))
      return
    }
    this.smallDeck.splice(position, 1)
    this.smallAt = context.elapsed + between(this.rng, ...this.plan.smallGap)
  }

  private begin(kind: OddityKind, context: OddityContext): boolean {
    if (POWERED.has(kind) && !context.powered) return false
    const site = kind === 'robot' ? this.robotSite(context) : kind === 'steps' ? this.stepsSite(context) : this.choose(kind, context)
    if (!site) return false
    const oddity: Oddity = {
      ...site, id: ++this.count, kind, phase: 'still', age: 0, span: 1, life: 0, limit: 0, done: false, seen: 0, unseen: 0, line: -1,
      seats: [], lit: 0, path: [], step: 0, deaf: 0, pause: 0, follows: '', trail: [], walked: 0, still: 0, owed: [], stops: 0,
    }
    this.active.push(oddity)
    this.used.add(`${kind}${site.floor}${site.room}`)
    this.sinceStart = 0
    this.misses = 0
    this.open(oddity, context)
    return true
  }

  private open(oddity: Oddity, context: OddityContext) {
    const { rng } = this
    switch (oddity.kind) {
      case 'lecture':
        oddity.seats = lectureSeats(oddity.floor, oddity.room, oddity.id)
        return this.enter(oddity, 'murmur', between(rng, 60, 85), 'lecture-voice')
      case 'robot':
        oddity.limit = between(rng, 65, 100)
        oddity.variant = pick(rng, this.plan.robotVariants)
        return this.enter(oddity, 'roll', oddity.limit, 'robot-start')
      case 'printer':
        return this.enter(oddity, 'wake', 1.6, 'printer-wake')
      case 'coffee':
        return this.enter(oddity, 'run', between(rng, 5, 8), 'coffee-grind')
      case 'lift':
        return this.enter(oddity, 'wake', 2.4, 'lift-arrive')
      case 'projector':
        oddity.variant = Math.floor(rng() * 3)
        return this.enter(oddity, 'run', between(rng, 18, 34), 'projector-on')
      case 'chairs':
        return this.enter(oddity, 'still', 90, 'chairs-scrape')
      case 'sleeper':
        return this.enter(oddity, 'still', 90, 'sleeper-breath')
      case 'steps':
        oddity.follows = context.players.reduce((best, player) => (gap(player, oddity) < gap(best, oddity) ? player : best)).id
        return this.enter(oddity, 'follow', between(rng, 16, 26))
    }
  }

  private enter(oddity: Oddity, phase: OddityPhase, span: number, cue?: OddityCue) {
    oddity.phase = phase
    oddity.span = span
    oddity.age = 0
    if (cue) this.emit(oddity, cue)
  }

  private emit(oddity: Oddity, cue: OddityCue, at: Body = oddity) {
    const event: OddityEvent = { type: 'oddity', kind: oddity.kind, cue, floor: at.floor, x: round(at.x), z: round(at.z) }
    if (oddity.line >= 0) event.line = oddity.line
    this.events.push(event)
  }

  private facing(player: OddityPlayer, target: Body, range: number, cone: number) {
    if (player.floor !== target.floor || gap(player, target) > range) return false
    return Math.abs(swing(player.yaw, heading(player, target))) < cone && this.world.clear(target.floor, player, target, 1.5)
  }

  private watched(target: Body & { room?: string }, players: readonly OddityPlayer[]) {
    return players.some((player) => (target.room && player.floor === target.floor && roomAt(player.floor, player.x, player.z)?.id === target.room && gap(player, target) < 14) || this.facing(player, target, 32, 0.95))
  }

  private observe(oddity: Oddity, players: readonly OddityPlayer[]) {
    const roomwide = oddity.kind === 'chairs'
    if (this.watched(roomwide ? oddity : { floor: oddity.floor, x: oddity.x, z: oddity.z }, players)) {
      oddity.seen += LOOK_EVERY
      oddity.unseen = 0
    } else oddity.unseen += LOOK_EVERY
    if (oddity.kind !== 'lecture') return
    const middle = oddity.seats[0] ?? oddity
    const lit = players.some((player) => player.light && (this.facing(player, oddity, 17, 0.3) || this.facing(player, { floor: oddity.floor, x: middle.x, z: middle.z }, 13, 0.3)))
    oddity.lit = lit ? oddity.lit + LOOK_EVERY : Math.max(0, oddity.lit - LOOK_EVERY * 0.5)
  }

  private behave(oddity: Oddity, dt: number, context: OddityContext, hunting: boolean) {
    const over = oddity.age >= oddity.span
    if (POWERED.has(oddity.kind) && !context.powered && oddity.phase !== 'rest') {
      oddity.done = true
      return
    }
    switch (oddity.kind) {
      case 'lecture':
        return this.lecture(oddity, context.players, over)
      case 'robot':
        return this.robot(oddity, dt, context, over)
      case 'steps':
        return this.steps(oddity, dt, context.players, over || hunting)
      case 'printer':
        if (oddity.phase === 'rest') oddity.done = oddity.unseen > 1.5 && oddity.age > 8
        else if (over && oddity.phase === 'wake') this.enter(oddity, 'run', between(this.rng, 9, 16), 'printer-run')
        else if (over) this.enter(oddity, 'rest', 30, 'printer-stop')
        return
      case 'coffee':
        if (oddity.phase === 'rest') oddity.done = oddity.unseen > 1.5
        else if (over && oddity.phase === 'run') this.enter(oddity, 'open', 7, 'coffee-drip')
        else if (over) this.enter(oddity, 'rest', 20)
        return
      case 'lift':
        if (oddity.phase === 'rest') oddity.done = true
        else if (over && oddity.phase === 'wake') this.enter(oddity, 'open', between(this.rng, 7, 12), 'lift-open')
        else if (over && oddity.phase === 'open') this.enter(oddity, 'close', 2, 'lift-close')
        else if (over) this.enter(oddity, 'rest', 1)
        return
      case 'projector':
        if (over || (oddity.age > 3 && context.players.some((player) => player.floor === oddity.floor && gap(player, oddity) < 3.2))) {
          this.emit(oddity, 'projector-off')
          oddity.done = true
        }
        return
      case 'chairs':
        oddity.done = (oddity.seen > 0.8 && oddity.unseen > 4) || (over && oddity.unseen > 1)
        return
      case 'sleeper':
        oddity.done = (oddity.seen > 0.5 && oddity.unseen > 0.5) || (over && oddity.unseen > 1)
        if (oddity.done && oddity.seen > 0.5) this.emit(oddity, 'sleeper-gone')
    }
  }

  private lecture(oddity: Oddity, players: readonly OddityPlayer[], over: boolean) {
    if (oddity.phase === 'murmur') {
      const close = players.some((player) => player.floor === oddity.floor && (gap(player, oddity) < 4.2 || oddity.seats.some((seat) => gap(player, seat) < 2.3)) && roomAt(player.floor, player.x, player.z)?.id === oddity.room)
      if (oddity.age > 1.5 && (close || oddity.lit >= 1.6)) this.enter(oddity, 'turn', 2.8, 'lecture-turn')
      else if (over && (oddity.age > LECTURE_END || !players.some((player) => player.floor === oddity.floor && gap(player, oddity) < EARSHOT))) this.enter(oddity, 'dark', 1.5, 'lecture-fade')
    } else if (over && oddity.phase === 'turn') this.enter(oddity, 'dark', 1.5, 'lecture-dark')
    else if (over) oddity.done = true
  }

  private robot(oddity: Oddity, dt: number, { players }: OddityContext, over: boolean) {
    const near = players.filter((player) => player.floor === oddity.floor).sort((a, b) => gap(a, oddity) - gap(b, oddity))[0]
    if (oddity.phase === 'off') {
      oddity.done = oddity.age > 2 && (oddity.unseen > 1 || over)
      return
    }
    if (oddity.phase === 'roll') {
      if (oddity.life > oddity.limit) return this.enter(oddity, 'off', 25, 'robot-off')
      if (near && oddity.deaf === 0 && gap(near, oddity) < NOTICE_RANGE && this.world.clear(oddity.floor, oddity, near, 0.6)) return this.enter(oddity, 'notice', between(this.rng, 4, 7), 'robot-stop')
      return this.drive(oddity, dt, near)
    }
    if (near && gap(near, oddity) < NOTICE_RANGE * 2) this.steer(oddity, heading(oddity, near), dt)
    if (!over) return
    if (oddity.phase === 'notice') {
      oddity.line = Math.floor(this.rng() * robotLines.length)
      this.enter(oddity, 'speak', 3.4, 'robot-speak')
    } else {
      oddity.line = -1
      oddity.deaf = between(this.rng, 14, 24)
      this.enter(oddity, 'roll', oddity.limit, 'robot-resume')
    }
  }

  private steer(oddity: Oddity, yaw: number, dt: number) {
    const turn = swing(oddity.yaw, yaw)
    oddity.yaw += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, turn))
    return Math.abs(turn)
  }

  private drive(oddity: Oddity, dt: number, near: OddityPlayer | undefined) {
    if (oddity.step >= oddity.path.length) {
      oddity.pause -= dt
      if (oddity.pause > 0) return
      oddity.pause = ROUTE_EVERY
      oddity.path = this.route(oddity, near) ?? []
      oddity.step = 0
      if (oddity.path.length === 0) return
    }
    const target = oddity.path[oddity.step]
    const left = gap(oddity, target)
    if (shuttered(this.world.shutters, oddity.floor, oddity, target)) {
      oddity.path = []
      return
    }
    if (left < 0.01) {
      oddity.step++
      return
    }
    const off = this.steer(oddity, heading(oddity, target), dt)
    if (off > 0.45 || (near && gap(near, oddity) < 0.9)) return
    const share = Math.min(1, (ROBOT_SPEED * dt * (1 - off)) / left)
    oddity.x += (target.x - oddity.x) * share
    oddity.z += (target.z - oddity.z) * share
  }

  private route(from: Body, near: Body | undefined): Body[] | null {
    const reachable = groupNear(from).filter((body) => gap(body, from) > 7 && gap(body, from) < 34)
    if (reachable.length === 0) return null
    const options = Array.from({ length: 8 }, () => pick(this.rng, reachable))
    if (near) options.sort((a, b) => Math.abs(gap(a, near) - 7) - Math.abs(gap(b, near) - 7))
    return robotRoute(from, options[0], this.world.shutters)
  }

  private steps(oddity: Oddity, dt: number, players: readonly OddityPlayer[], over: boolean) {
    const player = players.find(({ id }) => id === oddity.follows)
    if (!player || over) {
      oddity.done = true
      return
    }
    const last = oddity.trail[oddity.trail.length - 1]
    if (!last || last.floor !== player.floor || gap(last, player) > 0.25) {
      oddity.trail.push({ floor: player.floor, x: player.x, z: player.z })
      if (oddity.trail.length > 28) oddity.trail.shift()
    }
    const moved = oddity.floor === player.floor ? gap(oddity, player) : 0
    const moving = moved > dt * 0.4
    Object.assign(oddity, { floor: player.floor, x: player.x, z: player.z })
    const behind = oddity.trail[Math.max(0, oddity.trail.length - 1 - Math.round(24 - 14 * Math.min(1, oddity.age / oddity.span)))]
    if (moving) {
      oddity.still = 0
      oddity.walked += moved
      if (oddity.walked < STRIDE) return
      oddity.walked = 0
      oddity.stops = oddity.stops || 1
      oddity.owed = [0.42, ...(this.rng() < 0.4 ? [1.25] : [])]
      this.emit(oddity, 'step', behind)
      return
    }
    oddity.still += dt
    if (oddity.owed.length === 0 || oddity.still < oddity.owed[0]) return
    oddity.owed.shift()
    this.emit(oddity, 'step-late', behind)
    if (oddity.owed.length === 0 && ++oddity.stops > 3) oddity.done = true
  }

  private suits(site: Body & { room: string }, { players, monster }: OddityContext, near: number, far: number) {
    const distances = players.filter((player) => player.floor === site.floor).map((player) => gap(player, site))
    if (distances.length === 0 || Math.min(...distances) < near || Math.min(...distances) > far) return false
    if (monster && monster.state !== 'absent' && monster.floor === site.floor && gap(monster, site) < 9) return false
    return !this.watched(site, players)
  }

  private choose(kind: Exclude<OddityKind, 'robot' | 'steps'>, context: OddityContext): Site | null {
    const wide = this.misses > WIDEN_AFTER
    const fits = shuffled(this.rng, sites[kind]).filter((site) => this.suits(site, context, wide ? 7 : 10, wide ? 42 : 30))
    const fresh = fits.filter((site) => !this.used.has(`${kind}${site.floor}${site.room}`))
    if (kind === 'chairs') return fits.find((site) => this.visited.has(`${site.floor}${site.room}`)) ?? null
    return fresh[0] ?? fits[0] ?? null
  }

  private robotSite(context: OddityContext): Site | null {
    const player = pick(this.rng, context.players)
    const around = aisles.filter((body) => body.floor === player.floor && gap(body, player) > 12 && gap(body, player) < 30)
    for (const body of shuffled(this.rng, around).slice(0, 4)) {
      const site = { ...body, yaw: heading(body, player), room: roomAt(body.floor, body.x, body.z)!.id, variant: 0 }
      if (this.suits(site, context, 10, 30) && this.route(site, player)) return site
    }
    return null
  }

  private stepsSite({ players }: OddityContext): Site | null {
    const lonely = players.filter((player) => players.every((other) => other === player || other.floor !== player.floor || gap(other, player) > 9))
    if (lonely.length === 0) return null
    const { floor, x, z, yaw } = pick(this.rng, lonely)
    return { floor, x, z, yaw, room: roomAt(floor, x, z)?.id ?? '', variant: 0 }
  }
}

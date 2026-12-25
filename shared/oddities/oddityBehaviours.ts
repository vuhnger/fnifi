import { roomAt } from '../map/building.ts'
import { angleOff, bearing, clamp, distance, wrapAngle } from '../common/math.ts'
import type { Watcher } from './glimpse.ts'
import { type Oddity, type OddityCue, type OddityKind, type OddityPhase, type OddityPlayer, ROBOT_LINES, ROBOT_SPEED } from './oddity.ts'
import { isShuttered, lectureSeats, planRobotRoute } from './odditySites.ts'
import { type Rng, between, pick } from '../common/rng.ts'
import type { Body, World } from '../map/world.ts'

export type Surroundings = Pick<World, 'clear' | 'shutters'>
export type Stage = { rng: Rng; world: Surroundings; robotVariants: readonly number[]; emit: (oddity: Oddity, cue: OddityCue, at?: Body) => void }
type Moment = { dt: number; look: boolean; over: boolean; hunting: boolean; players: readonly OddityPlayer[] }
export type Update = (moment: Moment) => void
type Behaviour = (oddity: Oddity, stage: Stage, players: readonly OddityPlayer[]) => Update
type Stretch = [phase: OddityPhase, span: number | [number, number], cue?: OddityCue]

export const LOOK_EVERY = 0.2
const TURN_RATE = 1.7
const NOTICE_RANGE = 4.6
const ROUTE_EVERY = 0.6
const STRIDE = 0.78
const TRAIL_LENGTH = 28
const STOPS = 3
const EARSHOT = 18
const LECTURE_END = 150

export const VIEW_CONE = 1.1

export function isFacing(world: Surroundings, player: Watcher, target: Body, range: number, cone: number) {
  if (player.floor !== target.floor || distance(player, target) > range) return false
  return angleOff(player, player.yaw, target) < cone && world.clear(target.floor, player, target, 1.5)
}

function enter(oddity: Oddity, { rng, emit }: Stage, [phase, span, cue]: Stretch) {
  oddity.phase = phase
  oddity.span = typeof span === 'number' ? span : between(rng, ...span)
  oddity.age = 0
  if (cue) emit(oddity, cue)
}

const machine = (stretches: Stretch[], isFinished: (oddity: Oddity) => boolean): Behaviour => (oddity, stage) => {
  let next = 0
  const advance = () => enter(oddity, stage, stretches[next++])
  advance()
  return ({ over }) => {
    if (next === stretches.length) oddity.done = isFinished(oddity)
    else if (over) advance()
  }
}

const projector: Behaviour = (oddity, stage) => {
  oddity.variant = Math.floor(stage.rng() * 3)
  enter(oddity, stage, ['run', [18, 34], 'projector-on'])
  return ({ over, players }) => {
    oddity.done = over || (oddity.age > 3 && players.some((player) => player.floor === oddity.floor && distance(player, oddity) < 3.2))
    if (oddity.done) stage.emit(oddity, 'projector-off')
  }
}

const chairs: Behaviour = (oddity, stage) => {
  enter(oddity, stage, ['still', 90, 'chairs-scrape'])
  return ({ over }) => {
    oddity.done = (oddity.seen > 0.8 && oddity.unseen > 4) || (over && oddity.unseen > 1)
  }
}

const sleeper: Behaviour = (oddity, stage) => {
  enter(oddity, stage, ['still', 90, 'sleeper-breath'])
  return ({ over }) => {
    oddity.done = (oddity.seen > 0.5 && oddity.unseen > 0.5) || (over && oddity.unseen > 1)
    if (oddity.done && oddity.seen > 0.5) stage.emit(oddity, 'sleeper-gone')
  }
}

const lecture: Behaviour = (oddity, stage) => {
  const seats = lectureSeats(oddity.floor, oddity.room, oddity.id)
  const middle = { ...(seats[0] ?? oddity), floor: oddity.floor }
  let lit = 0
  const isLit = (player: OddityPlayer) => player.light && (isFacing(stage.world, player, oddity, 17, 0.3) || isFacing(stage.world, player, middle, 13, 0.3))
  const isInside = (player: OddityPlayer) =>
    player.floor === oddity.floor && (distance(player, oddity) < 4.2 || seats.some((seat) => distance(player, seat) < 2.3)) && roomAt(player.floor, player.x, player.z)?.id === oddity.room
  const canHear = (player: OddityPlayer) => player.floor === oddity.floor && distance(player, oddity) < EARSHOT
  const murmur = ({ over, players }: Moment) => {
    if (oddity.age > 1.5 && (lit >= 1.6 || players.some(isInside))) enter(oddity, stage, ['turn', 2.8, 'lecture-turn'])
    else if (over && (oddity.age > LECTURE_END || !players.some(canHear))) enter(oddity, stage, ['dark', 1.5, 'lecture-fade'])
  }
  enter(oddity, stage, ['murmur', [60, 85], 'lecture-voice'])
  return (moment) => {
    if (moment.look) lit = moment.players.some(isLit) ? lit + LOOK_EVERY : Math.max(0, lit - LOOK_EVERY * 0.5)
    if (oddity.phase === 'murmur') murmur(moment)
    else if (moment.over && oddity.phase === 'turn') enter(oddity, stage, ['dark', 1.5, 'lecture-dark'])
    else if (moment.over) oddity.done = true
  }
}

function steer(oddity: Oddity, target: Body, dt: number) {
  const turn = wrapAngle(bearing(oddity, target) - oddity.yaw)
  oddity.yaw += clamp(turn, -TURN_RATE * dt, TURN_RATE * dt)
  return Math.abs(turn)
}

function createDrive(oddity: Oddity, { rng, world }: Stage) {
  let path: Body[] = []
  let pause = 0
  return (dt: number, near: OddityPlayer | undefined) => {
    if (path.length === 0) {
      pause -= dt
      if (pause > 0) return
      pause = ROUTE_EVERY
      path = planRobotRoute(rng, world.shutters, oddity, near) ?? []
      if (path.length === 0) return
    }
    const target = path[0]
    const left = distance(oddity, target)
    if (isShuttered(world.shutters, oddity.floor, oddity, target)) {
      path = []
      return
    }
    if (left < 0.01) {
      path.shift()
      return
    }
    const off = steer(oddity, target, dt)
    if (off > 0.45 || (near && distance(near, oddity) < 0.9)) return
    const share = Math.min(1, (ROBOT_SPEED * dt * (1 - off)) / left)
    oddity.x += (target.x - oddity.x) * share
    oddity.z += (target.z - oddity.z) * share
  }
}

const robot: Behaviour = (oddity, stage) => {
  const { rng, world } = stage
  const limit = between(rng, 65, 100)
  const drive = createDrive(oddity, stage)
  let life = 0
  let deaf = 0
  const roll = (dt: number, near: OddityPlayer | undefined) => {
    if (life > limit) enter(oddity, stage, ['off', 25, 'robot-off'])
    else if (near && deaf === 0 && distance(near, oddity) < NOTICE_RANGE && world.clear(oddity.floor, oddity, near, 0.6)) enter(oddity, stage, ['notice', [4, 7], 'robot-stop'])
    else drive(dt, near)
  }
  const speak = () => {
    oddity.line = Math.floor(rng() * ROBOT_LINES)
    enter(oddity, stage, ['speak', 3.4, 'robot-speak'])
  }
  const resume = () => {
    oddity.line = undefined
    deaf = between(rng, 14, 24)
    enter(oddity, stage, ['roll', limit, 'robot-resume'])
  }
  oddity.variant = pick(rng, stage.robotVariants)
  enter(oddity, stage, ['roll', limit, 'robot-start'])
  return ({ dt, over, players }) => {
    life += dt
    deaf = Math.max(0, deaf - dt)
    const near = players.filter((player) => player.floor === oddity.floor).sort((a, b) => distance(a, oddity) - distance(b, oddity))[0]
    if (oddity.phase === 'off') oddity.done = oddity.age > 2 && (oddity.unseen > 1 || over)
    else if (oddity.phase === 'roll') roll(dt, near)
    else {
      if (near && distance(near, oddity) < NOTICE_RANGE * 2) steer(oddity, near, dt)
      if (over && oddity.phase === 'notice') speak()
      else if (over) resume()
    }
  }
}

function createTrail(oddity: Oddity) {
  const trail: Body[] = []
  return {
    follow({ floor, x, z }: Body) {
      const last = trail[trail.length - 1]
      if (last?.floor === floor && distance(last, { x, z }) <= 0.25) return
      trail.push({ floor, x, z })
      if (trail.length > TRAIL_LENGTH) trail.shift()
    },
    behind: () => trail[Math.max(0, trail.length - 1 - Math.round(24 - 14 * Math.min(1, oddity.age / oddity.span)))],
  }
}

const steps: Behaviour = (oddity, stage, bystanders) => {
  const followed = bystanders.reduce((best, player) => (distance(player, oddity) < distance(best, oddity) ? player : best)).id
  const trail = createTrail(oddity)
  let walked = 0
  let still = 0
  let stops = 0
  let owed: number[] = []
  const walk = (moved: number) => {
    still = 0
    walked += moved
    if (walked < STRIDE) return
    walked = 0
    owed = stage.rng() < 0.4 ? [0.42, 1.25] : [0.42]
    stage.emit(oddity, 'step', trail.behind())
  }
  const stand = (dt: number) => {
    still += dt
    if (owed.length === 0 || still < owed[0]) return
    owed.shift()
    stage.emit(oddity, 'step-late', trail.behind())
    if (owed.length === 0) oddity.done = ++stops >= STOPS
  }
  enter(oddity, stage, ['follow', [16, 26]])
  return ({ dt, over, hunting, players }) => {
    const player = players.find(({ id }) => id === followed)
    if (!player || over || hunting) {
      oddity.done = true
      return
    }
    trail.follow(player)
    const moved = oddity.floor === player.floor ? distance(oddity, player) : 0
    Object.assign(oddity, { floor: player.floor, x: player.x, z: player.z })
    if (moved > dt * 0.4) walk(moved)
    else stand(dt)
  }
}

export const behaviours: Record<OddityKind, Behaviour> = {
  lecture,
  robot,
  projector,
  chairs,
  sleeper,
  steps,
  printer: machine([['wake', 1.6, 'printer-wake'], ['run', [9, 16], 'printer-run'], ['rest', 30, 'printer-stop']], ({ age, unseen }) => unseen > 1.5 && age > 8),
  coffee: machine([['run', [5, 8], 'coffee-grind'], ['open', 7, 'coffee-drip'], ['rest', 20]], ({ unseen }) => unseen > 1.5),
  lift: machine([['wake', 2.4, 'lift-arrive'], ['open', [7, 12], 'lift-open'], ['close', 2, 'lift-close'], ['rest', 1]], () => true),
}

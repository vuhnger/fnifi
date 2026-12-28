import { describe, expect, it } from 'vitest'
import { doors, isUndergroundRoom, roomAt, rooms } from '../../shared/map/building.ts'
import { isWalkable, nearestCell, cellCenter } from '../../shared/map/grid.ts'
import { findPath, isOpenOn } from '../../shared/map/nav.ts'
import { Oddities, type OddityContext, CHASE_QUIET, oddityNights } from '../../shared/oddities/oddities.ts'
import { type OddityEvent, type OddityKind, type OddityPlayer, type OddityView, ROBOT_SPEED, oddityKinds } from '../../shared/oddities/oddity.ts'
import { lectureSeats } from '../../shared/oddities/odditySites.ts'
import { between, createRng, pick } from '../../shared/common/rng.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { bottleNights } from '../support/nights.ts'

const STEP = 1 / 30
const NIGHT = 480
const seeds = [3, 11, 42]
const big = (kind: OddityKind) => kind === 'lecture' || kind === 'robot'

type Frame = { time: number; views: OddityView[]; players: OddityPlayer[] }
type Start = { time: number; kind: OddityKind; view: OddityView; distance: number; sinceChase: number }
type Night = { starts: Start[]; events: (OddityEvent & { time: number })[]; frames: Frame[]; slowest: number; average: number }

class Wanderer {
  readonly body: OddityPlayer
  private readonly rng
  private readonly night: number
  private path: Body[] = []
  private rest = 0

  constructor(id: string, seed: number, night = 5) {
    this.night = night
    this.rng = createRng(seed)
    this.body = { id, ...this.somewhere(), yaw: 0, light: true }
  }

  private somewhere(): Body {
    for (let attempt = 0; attempt < 50; attempt++) {
      const room = pick(this.rng, rooms.filter((entry) => entry.kind !== 'shaft' && entry.kind !== 'void' && !isUndergroundRoom(entry)))
      const rect = pick(this.rng, room.rects)
      const cell = nearestCell(room.floor, between(this.rng, rect.x0, rect.x1), between(this.rng, rect.z0, rect.z1))
      if (cell >= 0 && isOpenOn(this.night, cellCenter(cell))) return cellCenter(cell)
    }
    throw new Error('no walkable cell')
  }

  walk(dt: number) {
    this.rest -= dt
    if (this.rest > 0) return
    if (this.path.length === 0) {
      this.path = findPath(this.body, this.somewhere()) ?? []
      this.rest = between(this.rng, 0, 4)
      return
    }
    const target = this.path[0]
    const left = Math.hypot(target.x - this.body.x, target.z - this.body.z)
    const share = left > 0 ? Math.min(1, (2.6 * dt) / left) : 1
    if (left > 0.05) this.body.yaw = Math.atan2(target.x - this.body.x, target.z - this.body.z)
    this.body.x += (target.x - this.body.x) * share
    this.body.z += (target.z - this.body.z) * share
    this.body.floor = target.floor
    if (share === 1) this.path.shift()
  }
}

const measureDistance = (view: { floor: number; x: number; z: number }, players: readonly Body[]) =>
  Math.min(...players.filter(({ floor }) => floor === view.floor).map(({ x, z }) => Math.hypot(x - view.x, z - view.z)))

function openDoors(world: World, players: readonly Body[]) {
  for (const door of doors) world.doorOpen[door.id] = measureDistance(door, players) < 2
}

const isChasing = (monster: OddityContext['monster']) => monster?.state === 'chase' || monster?.state === 'attack'

function live(night: number, seed: number, options: { players?: number; monster?: (time: number, player: Body) => OddityContext['monster']; powered?: (time: number) => boolean } = {}): Night {
  const world = new World()
  const oddities = new Oddities(seed, night, world)
  const wanderers = Array.from({ length: options.players ?? 1 }, (_, index) => new Wanderer(`p${index}`, seed * 100 + night * 10 + index, night))
  const result: Night = { starts: [], events: [], frames: [], slowest: 0, average: 0 }
  const known = new Set<number>()
  let lastChase = -Infinity
  let spent = 0
  for (let tick = 0; tick < NIGHT / STEP; tick++) {
    const time = tick * STEP
    for (const wanderer of wanderers) wanderer.walk(STEP)
    const players = wanderers.map(({ body }) => body)
    if (tick % 10 === 0) openDoors(world, players)
    const monster = options.monster?.(time, players[0]) ?? null
    if (isChasing(monster)) lastChase = time
    const before = performance.now()
    oddities.update(STEP, { elapsed: time, powered: options.powered?.(time) ?? true, players, monster })
    const took = performance.now() - before
    spent += took
    result.slowest = Math.max(result.slowest, took)
    const views = oddities.view()
    for (const view of views.filter(({ id }) => !known.has(id))) {
      known.add(view.id)
      result.starts.push({ time, kind: view.kind, view, distance: measureDistance(view, players), sinceChase: time - lastChase })
    }
    result.events.push(...oddities.drain().map((event) => ({ ...event, time })))
    if (tick % 3 === 0) result.frames.push({ time, views, players: players.map((player) => ({ ...player })) })
  }
  result.average = spent / (NIGHT / STEP)
  return result
}

const lived = new Map<string, Night>()
const night = (number: number, seed: number) => {
  const key = `${number}/${seed}`
  if (!lived.has(key)) lived.set(key, live(number, seed))
  return lived.get(key)!
}
const everyNight = () => bottleNights.filter((number) => number <= oddityNights.length).flatMap((number) => seeds.map((seed) => ({ number, seed, ...night(number, seed) })))

function meet(kind: OddityKind, number = 5) {
  for (const seed of [...seeds, 5, 6, 7, 8, 9]) {
    const world = new World()
    const oddities = new Oddities(seed, number, world)
    const wanderer = new Wanderer('p', seed)
    for (let tick = 0; tick < NIGHT / STEP; tick++) {
      wanderer.walk(STEP)
      wanderer.body.light = false
      oddities.update(STEP, { elapsed: tick * STEP, powered: true, players: [wanderer.body], monster: null })
      const view = oddities.view().find((candidate) => candidate.kind === kind)
      if (view) {
        oddities.drain()
        return { oddities, view, world, elapsed: tick * STEP }
      }
    }
  }
  throw new Error(`never met ${kind}`)
}

it('keeps out of the room where the team is gathered', () => {
  const { view: { floor, x, z }, elapsed } = meet('lecture', 2)
  const room = roomAt(floor, x, z)!.id
  const seen = [null, { floor, room }].map((venue) => {
    const found = new Set<string>()
    for (const seed of [...seeds, 5, 6, 7, 8]) {
      const oddities = new Oddities(seed, 2, new World())
      const wanderer = new Wanderer('p', seed)
      for (let time = 0; time < Math.max(elapsed, NIGHT / 2); time += STEP) {
        wanderer.walk(STEP)
        oddities.update(STEP, { elapsed: time, powered: true, players: [wanderer.body], monster: null, venue })
        for (const view of oddities.view()) if (view.kind === 'lecture' || view.kind === 'projector') found.add(`${view.floor}${roomAt(view.floor, view.x, view.z)?.id}`)
      }
    }
    return found
  })
  expect(seen[0]).toContain(`${floor}${room}`)
  expect(seen[1]).not.toContain(`${floor}${room}`)
})

function run(oddities: Oddities, player: OddityPlayer, seconds: number, elapsed: number, each?: (view: OddityView[]) => void) {
  const events: OddityEvent[] = []
  for (let time = 0; time < seconds; time += STEP) {
    oddities.update(STEP, { elapsed: elapsed + time, powered: true, players: [player], monster: null })
    events.push(...oddities.drain())
    each?.(oddities.view())
  }
  return events
}

describe('oddities over a night', () => {
  it('repeats itself for the same seed and differs for another', () => {
    const { events } = live(3, 42)
    expect(events).toEqual(night(3, 42).events)
    expect(events).not.toEqual(night(3, 11).events)
  }, 60000)

  it('has a robot and a small oddity already on the first night', () => {
    for (const seed of seeds) {
      const kinds = night(1, seed).starts.map(({ kind }) => kind)
      expect(kinds).toContain('robot')
      expect(kinds.some((kind) => !big(kind))).toBe(true)
    }
  }, 60000)

  it('grows busier and shows every kind sooner or later', () => {
    const count = (number: number) => seeds.reduce((sum, seed) => sum + night(number, seed).starts.length, 0)
    expect(count(5)).toBeGreaterThan(count(1))
    const heard = new Set(everyNight().flatMap(({ events }) => events.map(({ kind }) => kind)))
    expect([...heard].sort()).toEqual([...oddityKinds].sort())
  }, 60000)

  it('keeps starts apart and never runs two big ones at once', () => {
    for (const { number, starts, frames } of everyNight()) {
      const { spacing } = oddityNights[number - 1]
      for (let index = 1; index < starts.length; index++) expect(starts[index].time - starts[index - 1].time).toBeGreaterThanOrEqual(spacing - 0.05)
      for (const { views } of frames) {
        expect(views.filter(({ kind }) => big(kind)).length).toBeLessThanOrEqual(1)
        expect(views.length).toBeLessThanOrEqual(3)
      }
      expect(starts.filter(({ kind }) => kind === 'robot').length).toBeLessThanOrEqual(2)
    }
  }, 60000)

  it('begins at a distance and out of sight', () => {
    for (const { starts } of everyNight()) {
      for (const { distance } of starts) {
        expect(distance).toBeGreaterThan(6.9)
        expect(distance).toBeLessThan(42.1)
      }
    }
    const all = everyNight().flatMap(({ starts }) => starts)
    expect(all.filter(({ distance }) => distance <= 30.1 && distance >= 9.9).length / all.length).toBeGreaterThan(0.8)
  }, 60000)

  it('starts every oddity inside a room', () => {
    for (const { view } of everyNight().flatMap(({ starts }) => starts)) {
      expect(roomAt(view.floor, view.x, view.z), `${view.kind} ${view.x},${view.z}`).toBeTruthy()
      if (view.kind === 'robot' || view.kind === 'lecture') expect(isWalkable(cellCenter(nearestCell(view.floor, view.x, view.z)))).toBe(true)
    }
  }, 60000)

  it('keeps the robot on the floor', () => {
    const robots = everyNight().flatMap(({ frames }) => frames.flatMap(({ views }) => views.filter(({ kind }) => kind === 'robot')))
    expect(robots.length).toBeGreaterThan(0)
    for (const robot of robots) expect(isWalkable(robot), `robot ${robot.x},${robot.z}`).toBe(true)
  }, 60000)

  it('sounds from inside a room, and plays steps where the player walked', () => {
    const wasAt = ({ frames }: Night, event: Night['events'][number]) =>
      frames.some(({ time, players: [player] }) => time <= event.time + 0.1 && time > event.time - 45 && player.floor === event.floor && Math.hypot(player.x - event.x, player.z - event.z) < 0.4)
    for (const night of everyNight()) {
      for (const event of night.events) expect(event.kind === 'steps' ? wasAt(night, event) : roomAt(event.floor, event.x, event.z), event.cue).toBeTruthy()
    }
  }, 60000)

  it('moves the robot smoothly and gets it somewhere', () => {
    let longest = 0
    for (const { frames } of everyNight()) {
      const travelled = new Map<number, number>()
      for (let index = 1; index < frames.length; index++) {
        const now = frames[index].views.find(({ kind }) => kind === 'robot')
        const before = frames[index - 1].views.find(({ id }) => id === now?.id)
        if (!now || !before) continue
        const step = Math.hypot(now.x - before.x, now.z - before.z)
        expect(now.floor).toBe(before.floor)
        expect(step / (frames[index].time - frames[index - 1].time)).toBeLessThan(ROBOT_SPEED + 0.2)
        travelled.set(now.id, (travelled.get(now.id) ?? 0) + step)
      }
      longest = Math.max(longest, ...travelled.values())
    }
    expect(longest).toBeGreaterThan(30)
  }, 60000)

  it('keeps quiet after a chase', () => {
    for (const seed of seeds) {
      const { starts, events } = live(5, seed, { monster: (time, player) => ({ floor: player.floor, x: player.x + 2, z: player.z, state: time % 90 < 15 ? 'chase' : 'patrol' }) })
      expect(starts.length).toBeGreaterThan(0)
      for (const { sinceChase } of starts) expect(sinceChase).toBeGreaterThanOrEqual(CHASE_QUIET - 0.05)
      for (const { cue, time } of events) if (cue === 'step') expect(time % 90).toBeGreaterThanOrEqual(15)
    }
  }, 60000)

  it('takes powered machines down with the power', () => {
    const { frames } = live(5, 11, { powered: (time) => time % 60 < 40 })
    for (const { time, views } of frames) if (time % 60 > 40.1) expect(views.filter(({ kind, phase }) => ['lift', 'projector', 'printer', 'coffee'].includes(kind) && phase !== 'rest')).toEqual([])
  }, 60000)

  it('stays small on the wire and cheap to run', () => {
    for (const { frames, average } of everyNight()) {
      expect(Math.max(...frames.map(({ views }) => JSON.stringify(views).length))).toBeLessThan(700)
      expect(average).toBeLessThan(0.25)
    }
    const crowd = live(5, 3, { players: 4 })
    expect(Math.max(...crowd.frames.map(({ views }) => JSON.stringify(views).length))).toBeLessThan(700)
    expect(crowd.average).toBeLessThan(0.4)
  }, 60000)

  it('now and then hands the real danger a place to look, once', () => {
    let lures = 0
    for (let seed = 1; seed <= 6; seed++) {
      const oddities = new Oddities(seed, 5, new World())
      const wanderer = new Wanderer('p', seed)
      for (let tick = 0; tick < NIGHT / STEP; tick++) {
        wanderer.walk(STEP)
        oddities.update(STEP, { elapsed: tick * STEP, powered: true, players: [wanderer.body], monster: null })
        const lure = oddities.takeLure()
        if (!lure) continue
        lures++
        expect(roomAt(lure.floor, lure.x, lure.z)).toBeTruthy()
        expect(oddities.takeLure()).toBeNull()
      }
    }
    expect(lures).toBeGreaterThan(2)
  }, 60000)
})

describe('a ghost lecture', () => {
  it('seats a repeatable audience inside the room', () => {
    const { view } = meet('lecture')
    const room = roomAt(view.floor, view.x, view.z)!
    const seats = lectureSeats(view.floor, room.id, view.id)
    expect(seats.length).toBeGreaterThan(8)
    expect(seats).toEqual(lectureSeats(view.floor, room.id, view.id))
    for (const seat of seats) expect(roomAt(view.floor, seat.x, seat.z)?.id).toBe(room.id)
  }, 60000)

  it('turns when somebody comes close, then is gone', () => {
    const { oddities, view, elapsed } = meet('lecture')
    const seat = lectureSeats(view.floor, roomAt(view.floor, view.x, view.z)!.id, view.id)[0]
    const phases = new Set<string>()
    const events = run(oddities, { id: 'p', floor: view.floor, x: seat.x + 0.6, z: seat.z, yaw: 0, light: false }, 8, elapsed, (views) => {
      const lecture = views.find(({ id }) => id === view.id)
      phases.add(lecture?.phase ?? 'gone')
    })
    expect([...phases]).toEqual(['murmur', 'turn', 'dark', 'gone'])
    expect(events.map(({ cue }) => cue).filter((cue) => cue.startsWith('lecture'))).toEqual(['lecture-turn', 'lecture-dark'])
  }, 60000)

  it('turns when a light rests on the lecturer', () => {
    const cues = (light: boolean) => {
      const { oddities, view, elapsed } = meet('lecture')
      const x = view.x - Math.sin(view.yaw) * 5
      const z = view.z - Math.cos(view.yaw) * 5
      const room = roomAt(view.floor, view.x, view.z)!
      const seats = lectureSeats(view.floor, room.id, view.id)
      const clear = seats.every((seat) => Math.hypot(seat.x - x, seat.z - z) > 2.4)
      const events = run(oddities, { id: 'p', floor: view.floor, x, z, yaw: view.yaw, light }, 4, elapsed)
      return { clear, turned: events.some(({ cue }) => cue === 'lecture-turn') }
    }
    expect(cues(true).turned).toBe(true)
    const dark = cues(false)
    if (dark.clear) expect(dark.turned).toBe(false)
  }, 60000)
})

describe('a cleaning robot', () => {
  it('stops, faces the player, speaks and moves on', () => {
    const { oddities, view, world, elapsed } = meet('robot')
    const beside = [[0.5, 1.5], [1.5, 0.2], [-1.5, 0.2]].map(([x, z]) => ({ x: view.x + x, z: view.z + z })).find((spot) => world.clear(view.floor, view, spot, 0.6))!
    const player: OddityPlayer = { id: 'p', floor: view.floor, ...beside, yaw: 0, light: false }
    const phases: string[] = []
    let facing = Infinity
    let line: number | undefined
    const events = run(oddities, player, 14, elapsed, (views) => {
      const robot = views.find(({ id }) => id === view.id)
      if (!robot) return
      if (phases.at(-1) !== robot.phase) phases.push(robot.phase)
      if (robot.phase !== 'speak') return
      line = robot.line
      facing = Math.abs(Math.sin((robot.yaw - Math.atan2(player.x - robot.x, player.z - robot.z)) / 2))
    })
    expect(phases.join()).toContain('notice,speak,roll')
    expect(line).toBeTypeOf('number')
    expect(facing).toBeLessThan(0.1)
    expect(events.map(({ cue }) => cue).filter((cue) => cue.startsWith('robot')).slice(0, 3)).toEqual(['robot-stop', 'robot-speak', 'robot-resume'])
  }, 60000)
})

describe('small oddities', () => {
  it('lets the sleeper vanish between two looks', () => {
    const { oddities, view, elapsed, world } = meet('sleeper')
    const spot = Array.from({ length: 24 }, (_, index) => (index / 24) * Math.PI * 2)
      .map((angle) => ({ floor: view.floor, x: view.x + Math.sin(angle) * 3, z: view.z + Math.cos(angle) * 3 }))
      .find((body) => isWalkable(body) && world.clear(view.floor, body, view, 1.5))!
    const yaw = Math.atan2(view.x - spot.x, view.z - spot.z)
    const present = () => oddities.view().some(({ id }) => id === view.id)
    run(oddities, { id: 'p', ...spot, yaw, light: false }, 2, elapsed)
    expect(present()).toBe(true)
    const events = run(oddities, { id: 'p', ...spot, yaw: yaw + Math.PI, light: false }, 1.5, elapsed + 2)
    expect(present()).toBe(false)
    expect(events.map(({ cue }) => cue)).toContain('sleeper-gone')
  }, 60000)

  it('lets the footsteps stop a beat too late', () => {
    const cues = everyNight().flatMap(({ events }) => events.filter(({ kind }) => kind === 'steps'))
    const late = cues.findIndex(({ cue }) => cue === 'step-late')
    expect(late).toBeGreaterThan(0)
    expect(cues[late].time - cues[late - 1].time).toBeGreaterThan(0.35)
  }, 60000)
})

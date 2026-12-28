import { describe, expect, it } from 'vitest'
import { bearing, distance, pointAhead } from '../../shared/common/math.ts'
import { AMBUSH, RETURN, SPEED } from '../../shared/game/rules.ts'
import { findFirstNight } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent, MonsterState } from '../../shared/game/state.ts'
import { type Door, doors, roomAt, listSides } from '../../shared/map/building.ts'
import { isWalkable, walkableLine } from '../../shared/map/grid.ts'
import { type Body, gap } from '../../shared/map/world.ts'
import { Monster } from '../../shared/monster/monster.ts'
import { createTeam } from '../support/team.ts'

const STEP = 0.05
const APPROACH = 12
const NIGHT_SECONDS = 400
const FAR = { floor: 3, x: 104, z: 15 } as const
const approaches = doors.filter(({ kind, floor }) => kind !== 'lift' && floor === 0).flatMap((door) => listSides(door, APPROACH).map((start) => ({ door, start })))
  .filter(({ door, start }) => isWalkable(start) && walkableLine(start.floor, start, pointAhead(door, bearing(door, start), 1.2)))

function walkTowards(night: number, { door, start }: (typeof approaches)[number], seconds: number) {
  const sim = new Simulation(3)
  sim.addPlayer('ada', 'Ada')
  sim.startNight(night)
  sim.world.doorLocked[door.id] = false
  sim.world.doorOpen[door.id] = false
  const ada = sim.players.get('ada')!
  ada.yaw = bearing(start, door)
  sim.monster.place(FAR, false)
  sim.monster.update = () => undefined
  sim.drain()
  for (let time = 0; time < seconds && !sim.monster.isPeering; time += STEP) {
    ada.body = { ...start }
    ada.speed = SPEED.walk
    sim.update(STEP)
  }
  sim.monster.update = Monster.prototype.update
  sim.drain()
  return { sim, ada, door, yaw: ada.yaw }
}

function meet(scene: ReturnType<typeof walkTowards>, reactionSeconds: number) {
  const { sim, ada, door, yaw } = scene
  const events: GameEvent[] = []
  let sprungAt = Infinity
  let nearest = Infinity
  for (let time = 0; time < 6 && ada.status === 'active'; time += STEP) {
    const isFleeing = time > sprungAt + reactionSeconds
    const next = { floor: ada.body.floor, ...pointAhead(ada.body, isFleeing ? yaw + Math.PI : yaw, (isFleeing ? SPEED.sprint : SPEED.walk) * STEP) }
    if (isWalkable(next)) ada.body = next
    sim.update(STEP)
    events.push(...sim.drain())
    if (sim.monster.state !== 'chase') continue
    if (sprungAt === Infinity) sprungAt = time
    nearest = Math.min(nearest, distance(sim.monster.body, ada.body))
  }
  return { events, nearest, burst: events.find((event) => event.type === 'door' && event.door === door.id) }
}

const hides = (night: number) => approaches.map((approach) => walkTowards(night, approach, AMBUSH.firstSeconds[1] + 5)).filter(({ sim }) => sim.monster.isPeering)

describe('an ambush', () => {
  const scenes = hides(findFirstNight('ambush'))

  it('hides him behind a closed door the player walks towards, where nobody can see him', () => {
    expect(scenes.length).toBeGreaterThan(0)
    for (const { sim, ada } of scenes) {
      expect(Math.min(...doors.map((door) => gap(sim.monster.body, door)))).toBeLessThan(AMBUSH.behindDoor + 0.1)
      expect(sim.monster.isUnseenAt(sim.monster.body, [ada])).toBe(true)
    }
  })

  it('throws the door open and chases the player, who gets away by running at once', () => {
    const { events, burst, nearest } = meet(scenes[0], 0.6)
    expect(burst).toMatchObject({ open: true, slam: true })
    expect(events.some((event) => event.type === 'chase' && event.player === 'ada')).toBe(true)
    expect(events.some(({ type }) => type === 'caught')).toBe(false)
    expect(nearest).toBeLessThan(AMBUSH.burstDistance)
  })

  it('gives up when nobody comes, and rests before the next', () => {
    const { sim, ada } = walkTowards(findFirstNight('ambush'), scenes[0].door === approaches[0].door ? approaches[0] : approaches.find(({ door }) => door === scenes[0].door)!, AMBUSH.firstSeconds[1] + 5)
    for (let time = 0; time < AMBUSH.patienceSeconds + 1; time += STEP) sim.update(STEP)
    expect(sim.monster.isPeering).toBe(false)
    expect(ada.status).toBe('active')
    for (let time = 0; time < AMBUSH.restSeconds[0] - 5; time += STEP) {
      sim.monster.place(FAR, false)
      ada.speed = SPEED.walk
      sim.update(STEP)
      expect(sim.monster.isPeering).toBe(false)
    }
  })

  it('waits for a player in the next room to come to the door', () => {
    const { sim, ada } = scenes.at(-1)!
    const { door } = (sim as unknown as { ambush: { trap: { door: Door } } }).ambush.trap
    const roomId = ({ floor, x, z }: Body) => roomAt(floor, x, z)!.id
    const offsets = Array.from({ length: 21 }, (_, index) => (index - 10) * 0.5)
    const near = offsets.flatMap((dx) => offsets.map((dz) => ({ floor: door.floor, x: door.x + dx, z: door.z + dz }))).filter(isWalkable)
    const beside = near.filter((spot) => gap(spot, door) < AMBUSH.burstDistance - 0.5 && !door.rooms.includes(roomId(spot)))
    expect(beside.length).toBeGreaterThan(0)
    ada.body = beside[0]
    sim.update(STEP)
    expect(sim.monster.isPeering).toBe(true)
    expect(sim.monster.state).not.toBe('chase')
  })

  it('leaves the first night alone', () => {
    expect(hides(findFirstNight('ambush') - 1)).toHaveLength(0)
  })
})

type Moment = { time: number; state: MonsterState; body: Body; nearest: number; isSeen: boolean }

function watchNight(night: number, size: number, seed: number) {
  const { sim, team } = createTeam(size, seed, night)
  const moments: Moment[] = []
  team.play(NIGHT_SECONDS, () => {
    const { state, body } = sim.monster
    const standing = sim.standing()
    const nearest = Math.min(...standing.map((player) => gap(player.body, body)))
    moments.push({ time: sim.time, state, body: { ...body }, nearest, isSeen: !sim.monster.isUnseenAt(body, standing) })
    return false
  })
  return moments
}

const watch = (night: number) => [1, 3].flatMap((size) => [1, 2, 3, 4].map((seed) => watchNight(night, size, seed)))
const changes = (moments: Moment[]) => moments.slice(1).map((to, index) => ({ from: moments[index], to }))
const isRaid = ({ from, to }: { from: Moment; to: Moment }) => to.state === 'chase' && gap(from.body, to.body) > RETURN.apart - 1

describe('a night after the first', () => {
  const nights = watch(3)
  const firstNights = watch(1)
  const steps = nights.flatMap(changes)
  const raids = steps.filter(isRaid)
  const departures = steps.filter(({ from, to }) => ['chase', 'search'].includes(from.state) && to.state === 'absent')

  it('has him leave unseen and burst out of another door, far enough away to react', () => {
    expect(raids.length).toBeGreaterThan(2)
    for (const { to } of raids) {
      expect(Math.min(...doors.map((door) => gap(to.body, door)))).toBeLessThan(AMBUSH.behindDoor + 1)
      expect(to.nearest).toBeGreaterThan(RETURN.range.nearest - 1)
    }
    expect(departures.length).toBeGreaterThan(0)
    for (const { to } of departures) expect(to.isSeen).toBe(false)
  })

  it('has him come out of different doors at uneven intervals', () => {
    expect(new Set(raids.map(({ to: { body } }) => `${Math.round(body.x)} ${Math.round(body.z)}`)).size).toBeGreaterThan(2)
    const waits = nights.flatMap((moments) => changes(moments).filter(isRaid).map(({ to }, index, all) => to.time - (all[index - 1]?.to.time ?? 0)))
    expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(30)
  })

  it('has him break off some of the chases without touching anybody', () => {
    const feints = steps.filter(({ from, to }) => from.state === 'chase' && ['absent', 'bolt'].includes(to.state))
    expect(feints.length).toBeGreaterThan(0)
  })

  it('has him run from a victim while others stand, which he never does the first night', () => {
    const flights = (moments: Moment[][]) => moments.flatMap(changes).filter(({ from, to }) => from.state === 'attack' && to.state === 'bolt')
    expect(flights(nights).length).toBeGreaterThan(0)
    expect(flights(firstNights)).toHaveLength(0)
  })

  it('leaves the first night alone', () => {
    expect(firstNights.flatMap(changes).some(isRaid)).toBe(false)
  })
})

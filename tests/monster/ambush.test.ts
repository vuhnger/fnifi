import { describe, expect, it } from 'vitest'
import { bearing, distance, pointAhead } from '../../shared/common/math.ts'
import { AMBUSH, SPEED } from '../../shared/game/rules.ts'
import { firstWith } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { type Door, doors, roomAt, sidesOf } from '../../shared/map/building.ts'
import { isWalkable, walkableLine } from '../../shared/map/grid.ts'
import { type Body, gap } from '../../shared/map/world.ts'
import { Monster } from '../../shared/monster/monster.ts'

const STEP = 0.05
const APPROACH = 12
const FAR = { floor: 3, x: 104, z: 15 } as const
const approaches = doors.filter(({ kind, floor }) => kind !== 'lift' && floor === 0).flatMap((door) => sidesOf(door, APPROACH).map((start) => ({ door, start })))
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
  const scenes = hides(firstWith('ambush'))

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
    const { sim, ada } = walkTowards(firstWith('ambush'), scenes[0].door === approaches[0].door ? approaches[0] : approaches.find(({ door }) => door === scenes[0].door)!, AMBUSH.firstSeconds[1] + 5)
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
    expect(hides(firstWith('ambush') - 1)).toHaveLength(0)
  })
})

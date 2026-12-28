import { describe, expect, it } from 'vitest'
import { MACHINE, rooms } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { measureDistances } from '../../shared/map/nav.ts'
import { MERCY_SECONDS, isBottle, itemSpots } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { bottleNights, FIGHT_NIGHT } from '../support/nights.ts'
import { carry } from '../support/bot.ts'

function playing(names: string[], night = 1, seed = 7) {
  const sim = new Simulation(seed)
  for (const name of names) sim.addPlayer(name, name)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  sim.drain()
  return { sim, first: sim.players.get(names[0])! }
}

function run(sim: Simulation, seconds: number) {
  for (let time = 0; time < seconds; time += 0.05) sim.update(0.05)
  return sim.drain()
}

const getMiddle = (kind: string) => {
  const room = rooms.find((entry) => entry.kind === kind && entry.floor === 0)!
  const [area] = room.rects
  const body = { floor: room.floor, x: (area.x0 + area.x1) / 2, z: (area.z0 + area.z1) / 2 }
  expect(isWalkable(body)).toBe(true)
  return body
}

describe('mercy for a lone player', () => {
  it('lets the first catch of the night go and kills on the second', () => {
    const { sim, first } = playing(['ada'])
    expect(sim.mercy).toBe(false)
    sim.capture(first)
    expect(sim.drain()).toContainEqual({ type: 'caught', player: 'ada', fatal: false })
    expect(sim.phase).toBe('playing')
    expect(first.status).toBe('downed')
    expect(sim.mercy).toBe(true)
    run(sim, MERCY_SECONDS - 0.5)
    expect(first.status).toBe('downed')
    expect(run(sim, 1)).toContainEqual({ type: 'revived', player: 'ada', spared: true })
    expect(first.status).toBe('active')
    sim.capture(first)
    expect(sim.drain()).toContainEqual({ type: 'caught', player: 'ada', fatal: true })
    expect(sim.phase).toBe('lost')
  })

  it('is given back when the next night starts', () => {
    const { sim, first } = playing(['ada'])
    sim.capture(first)
    sim.capture(first)
    expect(sim.phase).toBe('lost')
    sim.startNight(1)
    expect(sim.mercy).toBe(false)
    expect(first.recovering).toBe(false)
  })

  it('puts the bottles from the bag back out in the building', () => {
    const { sim, first } = playing(['ada'])
    carry(first, ['bottle', 'can', 'large'])
    const before = new Set(sim.supplies.items.map((item) => item.id))
    sim.capture(first)
    expect(first.bag).toEqual([])
    const returned = sim.supplies.items.filter((item) => !before.has(item.id))
    expect(returned.map((item) => item.kind).sort()).toEqual(['bottle', 'can', 'large'])
    for (const item of returned) {
      expect(isBottle(item.kind)).toBe(true)
      expect(itemSpots.some((spot) => spot.floor === item.floor && spot.x === item.x && spot.z === item.z)).toBe(true)
      expect(sim.supplies.items.filter((other) => other.floor === item.floor && other.x === item.x && other.y === item.y && other.z === item.z)).toHaveLength(1)
    }
  })

  it('returns the last bottle to the machine', () => {
    const { sim, first } = playing(['ada'], FIGHT_NIGHT)
    first.bag = ['last']
    sim.capture(first)
    const last = sim.supplies.items.find((item) => item.kind === 'last')!
    expect(last.floor).toBe(MACHINE.floor)
    expect(Math.hypot(last.x - MACHINE.x, last.z - MACHINE.z)).toBeLessThan(2)
  })

  it.each(bottleNights)('has Pantemannen walk away before the player is up on night %i', (night) => {
    const { sim, first } = playing(['ada'], night)
    const spot = getMiddle('corridor')
    first.body = spot
    first.yaw = Math.PI
    sim.monster.place({ ...spot, x: spot.x + 0.6 }, false)
    sim.monster.alert(first)
    for (let time = 0; time < 5 && first.status === 'active'; time += 0.05) sim.update(0.05)
    expect(first.status).toBe('downed')
    while (first.status === 'downed') sim.update(0.05)
    const locked = measureDistances(first.body, { doorPenalty: (door) => (sim.world.doorLocked[door] ? Infinity : 0) })
    expect(sim.monster.state).toBe('retreat')
    expect(locked.to(sim.monster.body)).toBeGreaterThan(9)
    let nearest = Infinity
    for (let time = 0; time < 12; time += 0.05) {
      sim.update(0.05)
      nearest = Math.min(nearest, locked.to(sim.monster.body))
    }
    expect(nearest).toBeGreaterThan(9)
    expect(first.status).toBe('active')
  })

  it('is not given to a team', () => {
    const { sim, first } = playing(['ada', 'bo'])
    sim.capture(first)
    run(sim, MERCY_SECONDS + 1)
    expect(first.status).toBe('downed')
    expect(sim.mercy).toBe(false)
    sim.capture(sim.players.get('bo')!)
    expect(sim.phase).toBe('lost')
  })
})

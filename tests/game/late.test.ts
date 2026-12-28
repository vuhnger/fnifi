import { describe, expect, it } from 'vitest'
import { EXIT, START } from '../../shared/map/building.ts'
import { distance } from '../../shared/common/math.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { isBottleNight } from '../../shared/game/nights.ts'
import { LATE, NIGHT_SECONDS, SPEED, enrage, latenessAt } from '../../shared/game/rules.ts'
import { nightRules } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { carry, tick, walkPath } from '../support/bot.ts'

const FAR = { floor: 0, x: 104, z: 15 } as const
const WATCHED_SECONDS = 60
const HALL = { floor: 0, x: 70, z: 15 } as const

function late(seconds: number, seed = 7) {
  const sim = new Simulation(seed)
  sim.addPlayer('a', 'Ada')
  sim.startNight(2)
  sim.elapsed = NIGHT_SECONDS + seconds
  const ada = sim.players.get('a')!
  ada.body = { ...START }
  sim.monster.place(FAR, false)
  sim.drain()
  return { sim, ada }
}

function approach(seconds: number, seed: number) {
  const { sim, ada } = late(seconds, seed)
  sim.capture = () => undefined
  const start = sim.elapsed
  let closest = Infinity
  let reachedAfter = WATCHED_SECONDS
  tick(sim, WATCHED_SECONDS, () => {
    if (sim.monster.body.floor !== ada.body.floor) return
    closest = Math.min(closest, distance(sim.monster.body, ada.body))
    if (closest < 1.5) reachedAfter = Math.min(reachedAfter, sim.elapsed - start)
  })
  return { closest, reachedAfter }
}

describe('after six', () => {
  it('goes on, tells everyone once and can still be won', () => {
    const { sim, ada } = late(-1)
    sim.monster.arrive = () => undefined
    sim.monster.state = 'absent'
    tick(sim, 3)
    expect(sim.phase).toBe('playing')
    expect(sim.drain().filter((event) => event.type === 'dawn')).toHaveLength(1)
    sim.objectives.plan = []
    sim.credit(sim.quota - sim.deposited)
    walkPath(sim, ada.id, EXIT, 4)
    sim.act(ada.id, { type: 'exit' })
    expect(sim.phase).toBe('won')
  })

  it('brings him to a player who stands still', () => {
    const seeds = [1, 2, 3, 4, 5]
    const average = (seconds: number, measure: 'closest' | 'reachedAfter') => (
      seeds.reduce((sum, seed) => sum + approach(seconds, seed)[measure], 0) / seeds.length
    )
    expect(average(LATE.worstAfter, 'closest')).toBeLessThan(6)
    expect(average(-NIGHT_SECONDS + 60, 'reachedAfter')).toBeGreaterThan(average(LATE.worstAfter, 'reachedAfter') + 5)
  })

  it('never makes him faster on foot than a player who runs, however angry he is', () => {
    expect(latenessAt(NIGHT_SECONDS)).toBe(0)
    expect(latenessAt(NIGHT_SECONDS * 10)).toBe(1)
    for (const { walk, run } of nightRules.map((rules, index) => enrage(rules, isBottleNight(index + 1) ? 1 : 0))) {
      expect(run).toBeLessThan(SPEED.sprint)
      expect(walk * 1.7 * (1 + LATE.haste)).toBeLessThan(SPEED.sprint)
    }
  })

  it('lets a smashed bottle end a chase once he has lost sight', () => {
    const { sim, ada } = late(60)
    ada.body = { ...HALL, x: HALL.x - 8 }
    sim.monster.place(HALL, false)
    sim.monster.alert(ada)
    expect(sim.monster.state).toBe('chase')
    const smash = { ...HALL, x: HALL.x + 8 }
    sim.monster.distract(smash)
    expect(sim.monster.state).toBe('chase')
    const hidden = Array.from({ length: 400 }, (_, index) => ({ floor: 0 as const, x: 55 + (index % 20) * 1.5, z: 2 + Math.floor(index / 20) * 1.5 }))
      .find((spot) => isWalkable(spot) && distance(spot, HALL) > 8 && !sim.monster.sees({ ...ada, body: spot }))!
    ada.body = hidden
    tick(sim, 0.2)
    carry(ada, ['bottle'])
    sim.act('a', { type: 'throw', yaw: 0, pitch: 0 })
    tick(sim, 1.4)
    expect(['search', 'investigate']).toContain(sim.monster.state)
  })
})

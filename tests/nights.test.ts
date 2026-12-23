import { describe, expect, it } from 'vitest'
import { teamOf } from './team.ts'

const nights = [1, 2, 3, 4, 5]
const sizes = [1, 2, 3, 4]
const matrix = nights.flatMap((night) => sizes.map((size) => ({ night, size })))

describe('every night with its objectives', () => {
  it.each(matrix)('night $night is winnable by $size, objectives included', { timeout: 30_000 }, ({ night, size }) => {
    for (const seed of [1, 6]) {
      const { sim, team } = teamOf(size, seed, night)
      sim.monster.arrive = () => undefined
      team.play(900)
      const failures = team.events.filter((event) => event.type === 'objective' && event.state === 'failed')
      expect(sim.phase, `seed ${seed}`).toBe(night === 5 ? 'ending' : 'won')
      expect(sim.objectives.tally.completed, `seed ${seed}`).toBeGreaterThan(0)
      expect(failures, `seed ${seed}`).toEqual([])
    }
  })
})

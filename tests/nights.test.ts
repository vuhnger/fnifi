import { describe, expect, it } from 'vitest'
import { teamOf } from './team.ts'

const nights = [1, 2, 3, 4, 5]
const sizes = [1, 2, 3, 4]
const matrix = nights.flatMap((night) => sizes.map((size) => ({ night, size })))

describe('every night with its objectives', () => {
  it.each(matrix)('night $night is winnable by $size, objectives included', { timeout: 120_000 }, ({ night, size }) => {
    const { losses, wins } = night === 5 ? { losses: 3, wins: 3 } : { losses: 0, wins: 2 }
    let cleanWins = 0
    let lost = 0
    for (let seed = 1; seed <= 8 && lost <= losses && cleanWins < wins; seed++) {
      const { sim, team } = teamOf(size, seed, night)
      sim.monster.arrive = () => undefined
      team.play(900)
      const hasFailed = team.events.some((event) => event.type === 'objective' && event.state === 'failed')
      if (sim.phase !== (night === 5 ? 'ending' : 'won') || hasFailed) lost++
      else if (sim.objectives.tally.completed > 0) cleanWins++
    }
    expect(cleanWins).toBe(wins)
  })
})

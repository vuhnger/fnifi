import { describe, expect, it } from 'vitest'
import { teamOf, teamSizes } from '../support/team.ts'
import { SHARED_NIGHT, bottleNights } from '../support/nights.ts'
import { nightOn } from '../../shared/game/nights.ts'

const matrix = bottleNights.flatMap((night) => teamSizes.filter((size) => night < SHARED_NIGHT || size === (night % teamSizes.length) + 1).map((size) => ({ night, size })))

describe('every night with its objectives', () => {
  it.each(matrix)('night $night is winnable by $size, objectives included', { timeout: 120_000 }, ({ night, size }) => {
    const { kind, ending } = nightOn(night)
    const { losses, wins } = kind === 'pantemannen' ? { losses: 3, wins: 3 } : { losses: 0, wins: 2 }
    let cleanWins = 0
    let lost = 0
    for (let seed = 1; seed <= 8 && lost <= losses && cleanWins < wins; seed++) {
      const { sim, team } = teamOf(size, seed, night)
      sim.monster.arrive = () => undefined
      team.play(kind === 'pantemannen' ? 1200 : 900)
      const hasFailed = team.events.some((event) => event.type === 'objective' && event.state === 'failed')
      if (sim.phase !== (ending ? 'ending' : 'won') || hasFailed) lost++
      else if (sim.objectives.tally.completed > 0) cleanWins++
    }
    expect(cleanWins).toBe(wins)
  })
})

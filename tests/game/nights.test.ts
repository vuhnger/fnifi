import { describe, expect, it } from 'vitest'
import { teamOf, teamSizes } from '../support/team.ts'
import { bottleNights } from '../support/nights.ts'
import { FIGHT_NIGHT, LAST_NIGHT } from '../../shared/game/rules.ts'

const phaseAfter = (night: number) => (night === FIGHT_NIGHT || night === LAST_NIGHT ? 'ending' : 'won')
const matrix = bottleNights.flatMap((night) => teamSizes.map((size) => ({ night, size })))

describe('every night with its objectives', () => {
  it.each(matrix)('night $night is winnable by $size, objectives included', { timeout: 120_000 }, ({ night, size }) => {
    const { losses, wins } = night === FIGHT_NIGHT ? { losses: 3, wins: 3 } : { losses: 0, wins: 2 }
    let cleanWins = 0
    let lost = 0
    for (let seed = 1; seed <= 8 && lost <= losses && cleanWins < wins; seed++) {
      const { sim, team } = teamOf(size, seed, night)
      sim.monster.arrive = () => undefined
      team.play(night === FIGHT_NIGHT ? 1200 : 900)
      const hasFailed = team.events.some((event) => event.type === 'objective' && event.state === 'failed')
      if (sim.phase !== phaseAfter(night) || hasFailed) lost++
      else if (sim.objectives.tally.completed > 0) cleanWins++
    }
    expect(cleanWins).toBe(wins)
  })
})

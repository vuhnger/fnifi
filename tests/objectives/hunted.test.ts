import { describe, expect, it } from 'vitest'
import { teamOf, teamSizes } from '../support/team.ts'
import { bottleNights } from '../support/nights.ts'

const seeds = Array.from({ length: 20 }, (_, index) => index + 1)
const matrix = teamSizes.flatMap((size) => bottleNights.map((night) => ({ size, night })))

describe('a hunted team', () => {
  it.each(matrix)('can win night $night as $size while playing the objectives', { timeout: 120_000 }, ({ night, size }) => {
    const won = seeds.some((seed) => {
      const { sim, team } = teamOf(size, seed, night)
      team.play(900)
      return sim.phase !== 'lost' && sim.phase !== 'playing' && sim.objectives.tally.completed > 0
    })
    expect(won).toBe(true)
  })
})

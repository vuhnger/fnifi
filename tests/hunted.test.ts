import { describe, expect, it } from 'vitest'
import { teamOf } from './team.ts'

const early = [1, 2, 3, 4, 5, 6]
const matrix = [
  { size: 1, night: 1, seeds: [3, 6, 7] },
  { size: 1, night: 2, seeds: [2, 13, 14] },
  { size: 1, night: 3, seeds: [9, 11, 12] },
  { size: 1, night: 4, seeds: [15, 17, 52] },
  { size: 1, night: 5, seeds: [11, 56, 124] },
  { size: 2, night: 1, seeds: [1, 3, 4] },
  { size: 2, night: 2, seeds: [5, 6, 7] },
  { size: 2, night: 3, seeds: [7, 9, 13] },
  { size: 2, night: 4, seeds: [2, 5, 8] },
  { size: 2, night: 5, seeds: [2, 9, 11] },
  ...[1, 2, 3, 4, 5].flatMap((night) => [3, 4].map((size) => ({ size, night, seeds: early }))),
]

describe('a hunted team', () => {
  it.each(matrix)('can win night $night as $size while playing the objectives', { timeout: 30_000 }, ({ night, size, seeds }) => {
    const won = seeds.some((seed) => {
      const { sim, team } = teamOf(size, seed, night)
      team.play(600)
      return sim.phase !== 'lost' && sim.phase !== 'playing' && sim.objectives.tally.completed > 0
    })
    expect(won).toBe(true)
  })
})

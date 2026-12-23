import { describe, expect, it } from 'vitest'
import { teamOf } from './team.ts'

const early = [1, 2, 3, 4, 5, 6]
const matrix = [
  { size: 1, night: 1, seeds: early },
  { size: 1, night: 2, seeds: early },
  { size: 1, night: 3, seeds: early },
  { size: 1, night: 4, seeds: [9, 10, 17] },
  { size: 1, night: 5, seeds: [21, 28, 36] },
  { size: 2, night: 1, seeds: [1, 3, 4] },
  { size: 2, night: 2, seeds: [5, 6, 7] },
  { size: 2, night: 3, seeds: [7, 9, 13] },
  { size: 2, night: 4, seeds: [3, 4, 10] },
  { size: 2, night: 5, seeds: [3, 6, 7] },
  ...[1, 2, 3, 4, 5].flatMap((night) => [3, 4].map((size) => ({ size, night, seeds: early }))),
]

describe('a hunted team', () => {
  it.each(matrix)('can win night $night as $size while playing the objectives', { timeout: 30_000 }, ({ night, size, seeds }) => {
    const won = seeds.some((seed) => {
      const { sim, team } = teamOf(size, seed, night)
      team.play(900)
      return sim.phase !== 'lost' && sim.phase !== 'playing' && sim.objectives.tally.completed > 0
    })
    expect(won).toBe(true)
  })
})

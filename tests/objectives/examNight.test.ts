import { describe, expect, it } from 'vitest'
import { LECTURER_NIGHT } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'

describe('the night of the Lecturer', () => {
  const seeds = Array.from({ length: 24 }, (_, index) => index + 1)
  const cases = teamSizes.flatMap((size) => (['won', 'lost'] as const).map((outcome) => ({ size, outcome })))

  it.each(cases)('can reach $outcome with $size', { timeout: 240_000 }, ({ size, outcome }) => {
    const reaches = (seed: number) => {
      const { sim, team } = createTeam(size, seed, LECTURER_NIGHT)
      if (outcome === 'lost') for (const id of [...sim.players.keys()].slice(1)) team.idle.add(id)
      team.play(1500)
      return sim.phase === outcome || (outcome === 'won' && sim.phase === 'ending')
    }
    expect(seeds.some(reaches)).toBe(true)
  })
})

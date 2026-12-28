import { describe, expect, it } from 'vitest'
import { nightOn } from '../../shared/game/nights.ts'
import type { teamsOn } from './nights.ts'
import { createTeam } from './team.ts'

type Teams = ReturnType<typeof teamsOn>

const patienceOn = (night: number) => (nightOn(night).kind === 'pantemannen' ? 1200 : 900)
const seeds = Array.from({ length: 20 }, (_, index) => index + 1)

export const winEveryNight = (teams: Teams) => describe('every night with its objectives', () => {
  it.each(teams)('night $night is winnable by $size, objectives included', { timeout: 120_000 }, ({ night, size }) => {
    const { kind, ending } = nightOn(night)
    const { losses, wins } = kind === 'pantemannen' ? { losses: 3, wins: 3 } : { losses: 0, wins: 2 }
    let cleanWins = 0
    let lost = 0
    for (let seed = 1; seed <= 8 && lost <= losses && cleanWins < wins; seed++) {
      const { sim, team } = createTeam(size, seed, night)
      sim.monster.arrive = () => undefined
      team.play(patienceOn(night))
      const hasFailed = team.events.some((event) => event.type === 'objective' && event.state === 'failed')
      if (sim.phase !== (ending ? 'ending' : 'won') || hasFailed) lost++
      else if (sim.objectives.tally.completed > 0) cleanWins++
    }
    expect(cleanWins).toBe(wins)
  })
})

export const winHunted = (teams: Teams) => describe('a hunted team', () => {
  it.each(teams)('can win night $night as $size while playing the objectives', { timeout: 120_000 }, ({ night, size }) => {
    const won = seeds.some((seed) => {
      const { sim, team } = createTeam(size, seed, night)
      team.play(patienceOn(night))
      return sim.phase !== 'lost' && sim.phase !== 'playing' && sim.objectives.tally.completed > 0
    })
    expect(won).toBe(true)
  })
})

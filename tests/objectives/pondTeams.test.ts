import { describe, expect, it } from 'vitest'
import { finaleStages } from '../../shared/game/state.ts'
import { isInPond } from '../../shared/map/pond.ts'
import { Divers, createCrew, skipStages, currentStage } from '../support/divers.ts'
import { runUntil } from '../support/run.ts'
import { teamSizes } from '../support/team.ts'

const SEEDS = [1, 2, 3, 4]
const underwater = finaleStages.pond.filter((stage) => stage !== 'dive')

describe('teams in the pond', () => {
  it.each(teamSizes)('can be won by %i', { timeout: 60_000 }, (size) => {
    const won = SEEDS.filter((seed) => {
      const { sim } = createCrew(size, seed)
      new Divers(sim, seed).play(900)
      return sim.phase === 'won'
    })
    expect(won.length).toBeGreaterThanOrEqual(SEEDS.length - 1)
  })

  it.each(underwater.flatMap((stage) => teamSizes.filter((size) => size > 1).map((size) => ({ stage, size }))))('goes on in $stage when one of $size leaves, comes back or goes for good', ({ stage, size }) => {
    const { sim, players } = createCrew(size)
    skipStages(sim, stage)
    const [first] = players
    sim.disconnect(first.id)
    runUntil(sim, 3)
    expect(sim.phase).toBe('playing')
    sim.reconnect(first.id)
    expect(first).toMatchObject({ status: 'active', held: false })
    expect(isInPond(first.body)).toBe(true)
    sim.removePlayer(first.id)
    runUntil(sim, 3)
    expect(sim.phase).toBe('playing')
    const crew = new Divers(sim, size)
    expect(['won', 'lost']).toContain(crew.play(900) && sim.phase)
  })
  it.each(teamSizes)('can loosen every grip with dead torches and one of %i left', { timeout: 60_000 }, (size) => {
    const { sim, players } = createCrew(size)
    skipStages(sim, 'grips')
    for (const player of players) player.battery = 0
    for (const player of players.slice(1)) player.status = 'dead'
    sim.diving.lurker.withdraw()
    new Divers(sim).play(400, () => currentStage(sim) === 'surface')
    expect(currentStage(sim)).toBe('surface')
  })
})

import { describe, expect, it } from 'vitest'
import { VISIT } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { VisitView } from '../../shared/game/state.ts'
import { tick } from '../support/bot.ts'
import { CLASS_NIGHT } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'

const foes = ['toddler', 'crowd'] as const
const currentScene = (sim: Simulation) => sim.finale!.view().scene as VisitView

function gather(...sides: (number | null)[]) {
  const { sim } = createTeam(sides.length, 1, CLASS_NIGHT)
  const players = [...sim.players.values()]
  for (const [index, player] of players.entries()) {
    const side = sides[index]
    if (side !== null) player.body = { ...VISIT.spots[side], x: VISIT.spots[side].x + index * 0.2 }
  }
  return { sim, players }
}

describe('the choice', () => {
  it.each(teamSizes.flatMap((size) => [0, 1].map((side) => ({ size, side }))))('of $size who all stand at $side', ({ size, side }) => {
    const { sim } = gather(...Array.from({ length: size }, () => side))
    tick(sim, VISIT.seconds - 1)
    expect(sim.finale!.foe).toBe('visit')
    tick(sim, 1.5)
    expect(sim.finale!.foe).toBe(foes[side])
  })

  it('waits while they disagree, and then follows most of them', () => {
    const { sim } = gather(0, 1, 1)
    tick(sim, VISIT.patience - 5)
    expect(sim.finale!.view()).toMatchObject({ foe: 'visit', progress: 0 })
    expect(currentScene(sim).stands.map(({ length }) => length)).toEqual([1, 2])
    tick(sim, 6)
    expect(sim.finale!.foe).toBe('crowd')
  })

  it.each([['a tie', [0, 1]], ['nobody', [null, null]]] as const)('is made for %s in the end', (_, sides) => {
    const { sim } = gather(...sides)
    tick(sim, VISIT.patience + 1)
    expect(foes).toContain(sim.finale!.foe)
  })

  it('starts over when somebody walks away', () => {
    const { sim, players: [player] } = gather(0, 0)
    tick(sim, VISIT.seconds - 1)
    player.body = { ...VISIT.spots[1] }
    tick(sim, 0.2)
    player.body = { ...VISIT.spots[0] }
    tick(sim, 2)
    expect(sim.finale!.foe).toBe('visit')
  })

  it.each(['removePlayer', 'disconnect'] as const)('does not wait for somebody after %s', (leave) => {
    const { sim } = gather(0, 1)
    sim[leave]('p0')
    tick(sim, VISIT.seconds + 0.5)
    expect(sim.finale!.foe).toBe('crowd')
  })

  it('is not made by an empty room', () => {
    const { sim } = gather(0)
    sim.disconnect('p0')
    tick(sim, 20)
    expect(sim.finale?.foe ?? 'visit').toBe('visit')
  })

  it.each([0, 1])('leads teams through the whole night from %i', { timeout: 120_000 }, (side) => {
    expect([1, 2, 3].some((seed) => {
      const { sim, team } = createTeam(3, seed, CLASS_NIGHT)
      team.choice = side
      team.play(900)
      return sim.phase === 'won'
    })).toBe(true)
  })
})

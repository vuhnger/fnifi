import { describe, expect, it } from 'vitest'
import { MACHINE } from '../../shared/map/building.ts'
import { BURN } from '../../shared/game/rules.ts'
import { finaleStages } from '../../shared/game/state.ts'
import { teamOf, teamSizes } from '../support/team.ts'

const stageOf = (name: (typeof finaleStages.pantemannen)[number]) => finaleStages.pantemannen.indexOf(name)

function fightOf(size: number, seed: number, stage = 0) {
  const { sim, team } = teamOf(size, seed, 5)
  sim.deposited = sim.quota - 1
  const [player] = sim.standing()
  player.bag = ['can']
  player.body = { floor: MACHINE.floor, x: MACHINE.x + 1.2, z: MACHINE.z }
  sim.act(player.id, { type: 'hold', kind: 'machine' })
  while (!sim.finale) sim.update(0.1)
  while (sim.finale.view().stage < stage) sim.finale.next()
  return { sim, team }
}

describe('the fight with Pantemannen', () => {
  const seeds = Array.from({ length: 40 }, (_, index) => index + 1)
  const cases = [
    ...teamSizes.map((size) => ({ size, idle: 0, outcome: 'ending' })),
    ...[1, 2, 3].map((size) => ({ size, idle: 0, outcome: 'lost' })),
    { size: 4, idle: 4, outcome: 'lost' },
  ]

  it.each(cases)('can reach $outcome with $size when $idle stand still', { timeout: 120_000 }, ({ size, idle, outcome }) => {
    const reaches = (seed: number) => {
      const { sim, team } = fightOf(size, seed)
      for (const id of [...sim.players.keys()].slice(0, idle)) team.idle.add(id)
      team.play(500)
      return sim.phase === outcome
    }
    expect(seeds.some(reaches)).toBe(true)
  })

  it('needs two beams at once from a team and one from a lone player', () => {
    for (const { size, beams, burns } of [{ size: 1, beams: 1, burns: true }, { size: 2, beams: 1, burns: false }, { size: 2, beams: 2, burns: true }]) {
      const { sim } = fightOf(size, 1, stageOf('light'))
      sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
      const players = sim.standing()
      players.forEach((player, index) => {
        player.body = { floor: 0, x: 92 + index * 0.6, z: 13 }
        Object.assign(player, { yaw: Math.PI, light: index < beams, battery: 1 })
      })
      sim.finale!.update(0.1)
      expect(sim.finale!.view().progress > 0, `${beams} of ${size}`).toBe(burns)
      expect(sim.monster.drag).toBeLessThan(1)
    }
    expect(BURN.beams).toBe(2)
  })
})

import { describe, expect, it } from 'vitest'
import { MACHINE } from '../shared/building.ts'
import { BURN } from '../shared/rules.ts'
import { finaleStages } from '../shared/state.ts'
import { teamOf } from './team.ts'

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
  it.each([
    { size: 1, winner: 3, loser: 1 },
    { size: 2, winner: 3, loser: 1 },
    { size: 3, winner: 1, loser: 10 },
    { size: 4, winner: 1, loser: 27 },
  ])('can be won and lost by $size', { timeout: 60_000 }, ({ size, winner, loser }) => {
    const play = (seed: number) => {
      const { sim, team } = fightOf(size, seed)
      team.play(500)
      return sim.phase
    }
    expect(play(winner)).toBe('ending')
    expect(play(loser)).toBe('lost')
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

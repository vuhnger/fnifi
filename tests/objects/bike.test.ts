import { describe, expect, it } from 'vitest'
import { teamOf } from '../support/team.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]

function measureRiding(night: number) {
  let present = 0
  let ridden = 0
  for (const seed of SEEDS) {
    const { sim, team } = teamOf(3, seed, night)
    const update = sim.update.bind(sim)
    sim.update = (dt: number) => {
      update(dt)
      if (sim.monster.state !== 'absent') present += dt
      if (sim.monster.riding) ridden += dt
    }
    team.play(160)
  }
  return ridden / present
}

describe('the bike', () => {
  it.each([3, 5])('is ridden for a good part of night %i', (night) => {
    expect(measureRiding(night)).toBeGreaterThan(0.2)
  }, 180000)
})

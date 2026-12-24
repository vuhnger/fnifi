import { describe, expect, it } from 'vitest'
import { teamOf } from './team.ts'

function measureRiding(night: number, seed: number) {
  const { sim, team } = teamOf(3, seed, night)
  const update = sim.update.bind(sim)
  let present = 0
  let ridden = 0
  sim.update = (dt: number) => {
    update(dt)
    if (sim.monster.state !== 'absent') present += dt
    if (sim.monster.riding) ridden += dt
  }
  team.play(160)
  return ridden / present
}

describe('the bike', () => {
  it.each([[3, 3], [5, 4]])('is ridden for a good part of night %i', (night, seed) => {
    expect(measureRiding(night, seed)).toBeGreaterThan(0.15)
  }, 90000)
})

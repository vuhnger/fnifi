import { describe, expect, it } from 'vitest'
import { GALLOP } from '../../shared/game/rules.ts'
import { FIGHT_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { gallopStart } from '../../shared/monster/gallop.ts'

const STEP = 0.05
const moments = Array.from({ length: 2000 }, (_, i) => 30 + i * 0.137)

function chase(night: number, elapsed: number) {
  const sim = new Simulation(1)
  for (const id of ['a', 'b']) sim.addPlayer(id, id)
  sim.startNight(night)
  sim.elapsed = elapsed
  const [prey, friend] = sim.standing()
  prey.body = { floor: 0, x: 62, z: 15.4 }
  friend.body = { floor: 0, x: 60, z: 15.4 }
  sim.monster.place({ floor: 0, x: 84, z: 15.4 }, false)
  sim.monster.bike = { floor: 2, x: 84, z: 15.4, yaw: 0 }
  sim.monster.alert(prey)
  return sim
}

describe('gallop', () => {
  it.each([[1, 0], [2, 0], [GALLOP.fromNight, GALLOP.chance], [FIGHT_NIGHT, GALLOP.chance]])('night %i', (night, chance) => {
    const starts = moments.map((elapsed) => gallopStart(night, elapsed) - elapsed).filter(Number.isFinite)
    expect(starts.length / moments.length).toBeCloseTo(chance, 1)
    expect(starts.every((after) => after >= GALLOP.after[0] && after <= GALLOP.after[1])).toBe(true)
  })

  it('look alone', () => {
    const chosen = moments.find((elapsed) => Number.isFinite(gallopStart(GALLOP.fromNight, elapsed)))!
    const plain = moments.find((elapsed) => !Number.isFinite(gallopStart(GALLOP.fromNight, elapsed)))!
    const record = (elapsed: number) => {
      const sim = chase(GALLOP.fromNight, elapsed)
      return Array.from({ length: 80 }, () => {
        sim.monster.update(STEP)
        sim.elapsed += STEP
        const [mine, theirs] = ['a', 'b'].map((id) => sim.snapshot(id).monster)
        expect(theirs).toEqual(mine)
        return mine
      })
    }
    const [galloped, ran] = [record(chosen), record(plain)]
    expect(galloped[0].isGalloping).toBeUndefined()
    expect(galloped.some(({ isGalloping }) => isGalloping)).toBe(true)
    expect(ran.some(({ isGalloping }) => isGalloping)).toBe(false)
    const withoutLook = (view: (typeof ran)[number]) => ({ ...view, isGalloping: undefined })
    expect(galloped.map(withoutLook)).toEqual(ran.map(withoutLook))
  })

  it('end', () => {
    const sim = chase(GALLOP.fromNight, moments.find((elapsed) => Number.isFinite(gallopStart(GALLOP.fromNight, elapsed)))!)
    sim.elapsed += GALLOP.after[1]
    expect(sim.monster.view().isGalloping).toBe(true)
    sim.monster.stun()
    expect(sim.monster.view().isGalloping).toBeUndefined()
  })
})

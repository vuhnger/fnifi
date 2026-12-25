import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { COMPANY_SECONDS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { runUntil } from '../support/run.ts'

const FAR = { floor: 0, x: 104, z: 15 } as const
const CORNER = { floor: 0, x: 15, z: 16 } as const
const LOCKED_ROOM = { floor: 2, x: 92, z: 8 } as const
const WALK_SECONDS = 15

function playing(seed: number) {
  const sim = new Simulation(seed)
  sim.addPlayer('ada', 'Ada')
  sim.startNight(1)
  sim.monster.place(FAR, false)
  sim.monster.menace = 1
  return { sim, ada: sim.players.get('ada')! }
}

function secondsUntilMet(seed: number) {
  const { sim, ada } = playing(seed)
  ada.body = { ...CORNER }
  return runUntil(sim, COMPANY_SECONDS + WALK_SECONDS, () => sim.monster.body.floor === ada.body.floor && distance(sim.monster.body, ada.body) < 14)
}

describe('a player he has not met for a while', () => {
  it('is sought out from the far end of the building', () => {
    for (const seed of [1, 2, 3]) expect(secondsUntilMet(seed)).toBeLessThan(COMPANY_SECONDS + WALK_SECONDS)
  })

  it('does not leave him standing when they are behind a locked door', () => {
    const { sim, ada } = playing(1)
    const stay = () => { ada.body = { ...LOCKED_ROOM }; return false }
    stay()
    runUntil(sim, COMPANY_SECONDS + WALK_SECONDS, stay)
    let strides = 0
    runUntil(sim, WALK_SECONDS, () => { strides += sim.monster.speed > 0 ? 1 : 0; return stay() })
    expect(strides).toBeGreaterThan(0)
  })
})

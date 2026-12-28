import { describe, expect, it } from 'vitest'
import { conditionOn, isFlooded } from '../../shared/game/conditions.ts'
import { getRules } from '../../shared/game/nights.ts'
import { FOG_SIGHT } from '../../shared/game/rules.ts'
import { SHARED_NIGHT, FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'

const seeds = Array.from({ length: 60 }, (_, seed) => seed)
const find = (wanted: ReturnType<typeof conditionOn>) => seeds.find((seed) => conditionOn(seed, 2) === wanted)!

function play(condition: ReturnType<typeof conditionOn>) {
  const sim = new Simulation(find(condition))
  sim.addPlayer('a', 'Ada')
  sim.startNight(2)
  return sim
}

describe('the condition of a night', () => {
  it('varies between games, and spares the first night and the fights', () => {
    expect(new Set(seeds.map((seed) => conditionOn(seed, 2)))).toEqual(new Set([null, 'fog', 'flood']))
    for (const night of [1, FIGHT_NIGHT, SURGEON_NIGHT, SHARED_NIGHT]) expect(seeds.map((seed) => conditionOn(seed, night)).every((condition) => condition === null)).toBe(true)
  })

  it('shortens his sight in fog and nothing else', () => {
    const { sight, ...rest } = getRules(2, 1)
    expect(play('fog').rules).toEqual({ ...rest, sight: sight * FOG_SIGHT })
    expect(play('flood').rules).toEqual({ sight, ...rest })
  })

  it('floods the basement only', () => {
    expect(isFlooded('flood', { floor: -1, x: 60, z: 10 })).toBe(true)
    expect(isFlooded('flood', { floor: 0, x: 60, z: 10 })).toBe(false)
    expect(isFlooded('flood', { floor: -2, x: 60, z: 10 })).toBe(false)
    expect(isFlooded('fog', { floor: -1, x: 60, z: 10 })).toBe(false)
  })

  it('is in the snapshot during the night and gone in the lobby', () => {
    const sim = play('fog')
    expect(sim.snapshot().condition).toBe('fog')
    sim.toLobby()
    expect(sim.snapshot().condition).toBeNull()
  })
})

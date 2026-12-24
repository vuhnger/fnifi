import { describe, expect, it } from 'vitest'
import { SPEED } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { PlayerStatus } from '../../shared/game/state.ts'
import { Encounter } from '../../src/render/oddities/echoes/encounter.ts'
import { NightMemory } from '../../src/render/oddities/echoes/nightMemory.ts'

const STEP = 0.1

function playNight(memory: NightMemory, night: number, seconds: number, statusAt: (time: number) => PlayerStatus = () => 'active') {
  const sim = new Simulation(1)
  const ada = sim.addPlayer('a', 'Ada')!
  sim.startNight(night)
  const { x } = ada.body
  const snapshot = sim.snapshot('a')
  let remembered = null
  for (let elapsed = 0; elapsed < seconds; elapsed += STEP) {
    const [view] = snapshot.players
    const players = [{ ...view, x: x + elapsed * SPEED.walk, speed: SPEED.walk, status: statusAt(elapsed) }]
    remembered = memory.record({ ...snapshot, elapsed, players }) ?? remembered
  }
  return { remembered, x }
}

describe('what the building remembers', () => {
  it('replays the route of the night before at the same time of night', () => {
    const memory = new NightMemory()
    const { x, remembered } = playNight(memory, 1, 60)
    expect(remembered).toEqual([])
    const [trace] = playNight(memory, 2, 1).remembered!
    for (const time of [3, 20.3, 58]) expect(trace.at(time)!.pose.x).toBeCloseTo(x + time * SPEED.walk, 1)
    expect(trace.at(70)).toBeNull()
  })

  it('remembers a night that was lost and tried again', () => {
    const memory = new NightMemory()
    playNight(memory, 1, 30)
    expect(playNight(memory, 1, 1).remembered).toHaveLength(1)
  })

  it('lies where the player fell and is gone while the player hid', () => {
    const memory = new NightMemory()
    playNight(memory, 1, 60, (time) => (time < 20 ? 'active' : time < 40 ? 'hidden' : 'downed'))
    const [trace] = playNight(memory, 2, 1).remembered!
    expect(trace.at(10)).toMatchObject({ lying: false })
    expect(trace.at(30)).toBeNull()
    expect(trace.at(50)).toMatchObject({ lying: true })
  })
})

describe('meeting last night', () => {
  const far = { distance: 20, isClear: true, isAhead: false }
  const met = { distance: 4, isClear: true, isAhead: true }

  function wait(encounter: Encounter, sighting: typeof far, seconds: number) {
    for (let time = 0; time < seconds; time += STEP) encounter.update(STEP, sighting)
    return encounter.stage
  }

  it('never appears before somebody\'s eyes', () => {
    const encounter = new Encounter()
    expect(wait(encounter, { ...far, isAhead: true }, 200)).toBe('gone')
    expect(wait(encounter, far, 1)).toBe('walking')
  })

  it('stops for somebody close, is gone when they look away and comes back later', () => {
    const encounter = new Encounter()
    wait(encounter, far, 60)
    expect(wait(encounter, { ...met, isClear: false }, 1)).toBe('walking')
    expect(wait(encounter, met, 1)).toBe('facing')
    expect(wait(encounter, { ...met, isAhead: false }, 2)).toBe('gone')
    expect(wait(encounter, far, 60)).toBe('gone')
    expect(wait(encounter, far, 20)).toBe('walking')
  })

  it('vanishes when touched', () => {
    const encounter = new Encounter()
    wait(encounter, far, 60)
    wait(encounter, met, 0.5)
    expect(wait(encounter, { ...met, distance: 1 }, 0.1)).toBe('gone')
  })
})

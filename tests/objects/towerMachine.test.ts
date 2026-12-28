import { expect, it, vi } from 'vitest'
import { Simulation } from '../../shared/game/simulation.ts'
import { towerMachineOn } from '../../shared/game/rules.ts'
import type { Body } from '../../shared/map/world.ts'
import { Sounds } from '../../src/game/cues/sounds.ts'

type Spot = { x: number; z: number }

const humming = vi.hoisted(() => new Set<Spot>())

vi.mock('../../src/audio/engine/engine.ts', () => ({
  AudioEngine: class {
    play = vi.fn()
    loop(_: string, spot: Spot) {
      humming.add(spot)
      return { gain: vi.fn(), rate: vi.fn(), move: vi.fn(), occlude: vi.fn(), stop: () => humming.delete(spot) }
    }
  },
}))

const NIGHT = 3
const machine = towerMachineOn(NIGHT)!

function listen(night: number, floor: Body['floor'], ...power: boolean[]) {
  humming.clear()
  const sim = new Simulation(1)
  sim.addPlayer('a', 'A')
  sim.startNight(night)
  const sounds = new Sounds(0)
  const [ear] = sim.snapshot('a').players
  return power.map((powered) => {
    const state = { ...ear, floor, x: machine.x + 2, z: machine.z, y: 0, night, powered, tension: 0, stamina: 1, chased: false, room: '', hidden: false, lungs: 1, isDry: true, isHushed: false, isPossessed: false, replica: null }
    sounds.update(0.1, sim.snapshot('a'), state, 0)
    return [...humming].some(({ x, z }) => x === machine.x && z === machine.z)
  })
}

it.each([
  ['on and powered', NIGHT, machine.floor, [true], [true]],
  ['a floor away', NIGHT, machine.floor - 1, [true], [true]],
  ['two floors away', NIGHT, machine.floor - 2, [true], [false]],
  ['without power', NIGHT, machine.floor, [false], [false]],
  ['through a power cut', NIGHT, machine.floor, [true, false, true], [true, false, true]],
  ['off that night', NIGHT + 1, machine.floor, [true], [false]],
] as [string, number, Body['floor'], boolean[], boolean[]][])('tower machine hum: %s', (_, night, floor, power, heard) => expect(listen(night, floor, ...power)).toEqual(heard))

import { expect, it } from 'vitest'
import { doors } from '../../shared/map/building.ts'
import { Simulation } from '../../shared/game/simulation.ts'

it('never closes a door on someone who stands in it', () => {
  const sim = new Simulation(7)
  sim.addPlayer('a', 'Ada')
  sim.addPlayer('b', 'Bo')
  sim.startNight(2)
  const door = doors.find(({ id, kind }) => kind !== 'lift' && !sim.world.doorLocked[id])!
  const [ada, bo] = ['a', 'b'].map((id) => sim.players.get(id)!.body)
  const use = () => {
    sim.act('a', { type: 'door', id: door.id })
    return sim.world.doorOpen[door.id]
  }
  Object.assign(ada, { floor: door.floor, x: door.x + 0.8, z: door.z + 0.8 })
  Object.assign(bo, { floor: door.floor, x: door.x, z: door.z })
  sim.world.doorOpen[door.id] = false
  expect(use()).toBe(true)
  expect(use()).toBe(true)
  bo.x += 2
  expect(use()).toBe(false)
})

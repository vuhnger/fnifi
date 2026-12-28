import { describe, expect, it } from 'vitest'
import { floors } from '../../shared/map/building.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { PlayerStatus } from '../../shared/game/state.ts'
import { SPACE_FLOOR } from '../../shared/map/universe.ts'
import type { Command } from '../../src/game/player/controls.ts'
import { Lookout, floorOutlines } from '../../src/game/player/lookout.ts'
import { LOBBY } from '../support/places.ts'

function scene(status: PlayerStatus) {
  const sim = new Simulation(1)
  for (const name of ['A', 'B', 'C']) sim.addPlayer(name, name)
  sim.startNight(1)
  const [self, , other] = sim.players.values()
  self.status = status
  other.body = { floor: 1, x: 40, z: 9 }
  const lookout = new Lookout()
  const take = () => {
    const snapshot = sim.snapshot('A')
    return { snapshot, self: snapshot.players[0] }
  }
  const watch = () => {
    const { snapshot, self } = take()
    return lookout.watch(snapshot, self).id
  }
  const press = (command: Command) => {
    const { snapshot, self } = take()
    lookout.obey(command, snapshot, self)
    return watch()
  }
  watch()
  return { sim, lookout, self, other, press, watch }
}

describe('what a lookout sees', () => {
  it.each([
    ['downed', 'A', ['B', 'C', 'A', 'B']],
    ['dead', 'B', ['C', 'B', 'C', 'B']],
    ['waiting', 'B', ['C', 'B', 'C', 'B']],
  ] as const)('goes round the teammates who are walking while %s', (status, first, order) => {
    const { press, watch } = scene(status)
    expect(watch()).toBe(first)
    expect(order.map(() => press('right'))).toEqual(order)
    expect(press('left')).toBe(order[2])
  })

  it('moves on when the teammate goes down, and home when the player gets up', () => {
    const { self, other, press, watch } = scene('downed')
    press('left')
    expect(watch()).toBe('C')
    other.status = 'downed'
    expect(watch()).toBe('A')
    other.status = 'active'
    self.status = 'active'
    expect(watch()).toBe('A')
    self.status = 'downed'
    expect(watch()).toBe('A')
  })

  it('aims at the teammate until the mouse moves, and again after a change', () => {
    const { lookout, other, press, watch } = scene('dead')
    press('right')
    expect(lookout.place).toEqual(other.body)
    lookout.aim(0.05, 0)
    const aimed = lookout.place
    expect(aimed.x).toBeGreaterThan(other.body.x)
    other.body = { ...LOBBY }
    watch()
    expect(lookout.place).toBe(aimed)
    press('left')
    press('right')
    expect(lookout.place).toEqual(LOBBY)
  })

  it('keeps the aim on the floor it is on, and the floor in the building', () => {
    const { lookout, press } = scene('dead')
    lookout.aim(50, 50)
    const { x1, z1 } = floorOutlines.get(LOBBY.floor)!
    expect(lookout.place).toMatchObject({ x: x1, z: z1 })
    floors.forEach(() => press('forward'))
    expect(lookout.place.floor).toBe(floors.at(-1))
    expect(lookout.place.x).toBe(floorOutlines.get(floors.at(-1)!)!.x1)
    floors.forEach(() => press('back'))
    expect(lookout.place.floor).toBe(floors[0])
  })

  it('leaves the aim in the building when the teammate is in space', () => {
    const { lookout, other, press } = scene('dead')
    const before = lookout.place
    other.body = { floor: SPACE_FLOOR, x: 0, z: 0 }
    expect(press('right')).toBe('C')
    expect(lookout.place).toEqual(before)
  })
})

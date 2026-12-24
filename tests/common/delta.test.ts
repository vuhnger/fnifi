import { describe, expect, it } from 'vitest'
import { diff, patch, settle } from '../../shared/common/delta.ts'
import { Simulation } from '../../shared/game/simulation.ts'

const overWire = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)))

describe('delta', () => {
  it('sends nothing when nothing changed and only the changed field otherwise', () => {
    const before = { time: 1, players: [{ x: 1, bag: ['can'] }, { x: 2, bag: [] }], loss: null }
    expect(diff(before, structuredClone(before))).toBeUndefined()
    const after = { ...before, players: [before.players[0], { x: 3, bag: [] }] }
    expect(diff(before, after)).toEqual({ players: { 1: { x: [3] } } })
  })

  it('leaves what did not change untouched', () => {
    const before = { a: { x: 1 }, b: { x: 1 } }
    const after = patch(before, { b: { x: [2] } }) as typeof before
    expect(after).toEqual({ a: { x: 1 }, b: { x: 2 } })
    expect(after.a).toBe(before.a)
    expect(before.b.x).toBe(1)
  })

  it('replaces lists that grow, shrink or become empty, and values that come and go', () => {
    const steps = [{ list: [1, 2], view: null }, { list: [1, 2, 3], view: { x: 1 } }, { list: [], view: { x: 1, y: 2 } }, { list: [4], view: null }]
    let copy: unknown = null
    let before: unknown = null
    for (const step of steps) {
      copy = patch(copy, overWire(diff(before, step)))
      before = step
      expect(copy).toEqual(step)
    }
  })

  it('rebuilds a whole game from its changes, far smaller than the game itself', () => {
    const sim = new Simulation(5)
    for (const name of ['a', 'b', 'c', 'd']) sim.addPlayer(name, name)
    sim.startNight(3)
    let before: unknown = null
    let copy: unknown = null
    let sent = 0
    let whole = 0
    for (let tick = 0; tick < 600; tick++) {
      sim.update(1 / 30)
      if (tick === 300) sim.removePlayer('b')
      const next = settle(sim.snapshot('a'))
      const change = overWire(diff(before, next))
      copy = patch(copy, change)
      before = next
      sent += JSON.stringify(change).length
      whole += JSON.stringify(next).length
      expect(copy).toEqual(next)
    }
    expect(sent).toBeLessThan(whole / 5)
  })
})

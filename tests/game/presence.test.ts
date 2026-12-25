import { describe, expect, it } from 'vitest'
import { Simulation } from '../../shared/game/simulation.ts'
import { BLISS } from '../../shared/map/bliss.ts'

function together() {
  const sim = new Simulation(7)
  sim.addPlayer('a', 'Ada')
  sim.addPlayer('b', 'Bo')
  sim.startNight(1)
  sim.drain()
  return { sim, ada: sim.players.get('a')!, bo: sim.players.get('b')! }
}

describe('a player who drops', () => {
  it('keeps their bag and place', () => {
    const { sim, bo } = together()
    bo.bag.push(...sim.supplies.items.slice(0, 1).map(({ kind }) => kind))
    const { bag, body } = structuredClone({ bag: bo.bag, body: bo.body })
    sim.disconnect('b')
    sim.update(1 / 30)
    expect(bo.status).toBe('away')
    sim.reconnect('b')
    expect(bo).toMatchObject({ status: 'active', bag, body })
  })

  it('breathes no stench until they are back', () => {
    const { sim, bo } = together()
    bo.body = { floor: BLISS.floor, x: 78.85, z: 8 }
    sim.update(1 / 30)
    const { stench } = bo
    expect(stench).toBeGreaterThan(0)
    sim.disconnect('b')
    for (let i = 0; i < 90; i++) sim.update(1 / 30)
    expect(bo.stench).toBe(stench)
  })

  it('hands the lobby to somebody who is there', () => {
    const { sim, ada, bo } = together()
    sim.disconnect('a')
    expect([ada.host, bo.host]).toEqual([false, true])
    sim.reconnect('a')
    expect([ada.host, bo.host]).toEqual([false, true])
  })

  it('keeps the night open until they are given up', () => {
    const { sim, ada } = together()
    sim.disconnect('b')
    ada.status = 'dead'
    sim.reconnect('a')
    expect(sim.phase).toBe('playing')
    sim.removePlayer('b')
    expect(sim.phase).toBe('lost')
  })

  it('starts the next night as away and comes back ready', () => {
    const { sim, bo } = together()
    sim.disconnect('b')
    sim.startNight(2)
    expect(bo.status).toBe('away')
    sim.reconnect('b')
    expect(bo.status).toBe('active')
  })
})

describe('a player who joins during a night', () => {
  it('waits without changing the night and plays the next one', () => {
    const { sim } = together()
    const { quota } = sim
    sim.addPlayer('c', 'Cy')
    const cy = sim.players.get('c')!
    expect([cy.status, sim.quota]).toEqual(['waiting', quota])
    sim.startNight(2)
    expect(cy.status).toBe('active')
  })
})

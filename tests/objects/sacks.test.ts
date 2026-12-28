import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { SACK, hasRoom, isBottle, pantValue } from '../../shared/game/rules.ts'
import { SHARED_NIGHT, FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { MACHINES, START, isUnderground } from '../../shared/map/building.ts'
import { UNDERGROUND } from '../../shared/map/underground.ts'
import { remoteDumpsters } from '../../shared/objects/dumpsters.ts'
import { carry, inFrontOfMachine, tick } from '../support/bot.ts'

function play(night: number, seed = 4) {
  const sim = new Simulation(seed)
  const ada = sim.addPlayer('a', 'Ada')!
  sim.startNight(night)
  sim.layBottles()
  sim.drain()
  const sacks = () => sim.supplies.items.filter(({ kind }) => kind === 'sack')
  const feed = (machine = 0) => {
    ada.body = inFrontOfMachine(machine)
    sim.act('a', { type: 'hold', kind: 'machine' })
    tick(sim, 0.8)
  }
  return { sim, ada, sacks, feed }
}

describe('the sack of bottles', () => {
  it.each([[1, 0], [2, 1], [3, 1], [FIGHT_NIGHT, 1], [SURGEON_NIGHT, 0], [SURGEON_NIGHT + 1, 1], [SHARED_NIGHT, 0]])('on night %i hides %i', (night, count) => {
    expect(play(night).sacks()).toHaveLength(count)
  })

  it('waits for Pantemannen, and starts over with the night', () => {
    const { sim, sacks } = play(2)
    sim.startNight(2)
    expect(sacks()).toHaveLength(0)
    tick(sim, sim.rules.arrival - 1)
    expect(sacks()).toHaveLength(0)
    expect(sim.drain().some(({ type }) => type === 'sack')).toBe(false)
    tick(sim, 2)
    expect(sacks()).toHaveLength(1)
  })

  it('lies on a dumpster far from every way down, in a new place every night', () => {
    const places = new Set<string>()
    for (let seed = 1; seed < 20; seed++) {
      const [sack] = play(2, seed).sacks()
      expect(isUnderground(sack!)).toBe(true)
      expect(remoteDumpsters.some((spot) => distance(spot, sack!) < 0.01)).toBe(true)
      places.add(`${sack!.x},${sack!.z}`)
    }
    expect(places.size).toBeGreaterThan(8)
  })

  it('takes one place in the bag', () => {
    expect(hasRoom(['bottle', 'bottle', 'can', 'can', 'sack'], 'sack')).toBe(true)
    expect(hasRoom(['bottle', 'bottle', 'can', 'can', 'sack', 'sack'], 'sack')).toBe(false)
  })

  it.each([...MACHINES.keys()])('counts as two bottles in machine %i, whichever that is', (machine) => {
    const { sim, ada, feed } = play(Math.max(2, MACHINES[machine].nights[0]))
    ada.bag = ['sack']
    feed(machine)
    expect(ada.bag).toEqual([])
    expect(sim).toMatchObject({ deposited: SACK.bottles, money: pantValue.sack })
  })

  it('opens the exit once when it takes the count past the quota', () => {
    const { sim, ada, feed } = play(2)
    sim.objectives.plan = []
    sim.deposited = sim.quota - 1
    carry(ada, ['sack', 'bottle'], 0)
    feed()
    feed()
    expect(sim.deposited).toBe(sim.quota + SACK.bottles)
    expect(sim.drain().filter(({ type }) => type === 'quota')).toHaveLength(1)
    expect(sim.exitOpen).toBe(true)
  })

  it('leaves a way to win without it', () => {
    const { sim } = play(2)
    const loose = sim.supplies.items.filter(({ kind, floor }) => isBottle(kind) && floor > UNDERGROUND)
    expect(loose.length).toBeGreaterThanOrEqual(sim.quota)
  })

  it('is hinted at once a night, and clinks only while somebody is below', () => {
    const { sim, ada } = play(2)
    const heard = (act: string) => sim.drain().filter((event) => event.type === 'sack' && event.act === act).length
    tick(sim, SACK.announceSeconds + 1)
    expect(heard('hinted')).toBe(1)
    ada.body = { ...START }
    tick(sim, 20)
    expect(heard('clinked')).toBe(0)
    ada.body = { floor: -2, x: 45, z: 10.5 }
    tick(sim, SACK.clinkSeconds.most + 1)
    expect(heard('clinked')).toBeGreaterThanOrEqual(1)
  })
})

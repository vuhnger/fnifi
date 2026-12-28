import { describe, expect, it } from 'vitest'
import { MACHINES, isMachineOn } from '../../shared/map/building.ts'
import { isOpenOn } from '../../shared/map/nav.ts'
import { nightOn } from '../../shared/game/nights.ts'
import { SPARE_BOTTLES, THEFT, isBottle, isTowerSpot } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { carry, inFrontOfMachine, tick } from '../support/bot.ts'
import { bottleNights } from '../support/nights.ts'

const towerOn = (night: number) => MACHINES.findIndex((machine) => isTowerSpot(machine) && isMachineOn(night, machine))
const TOWER = towerOn(3)
const seeds = Array.from({ length: 12 }, (_, index) => index + 1)

function start(night: number, seed = 1, players = 1) {
  const sim = new Simulation(seed)
  for (let i = 0; i < players; i++) sim.addPlayer(`p${i}`, `P${i}`)
  sim.startNight(night)
  sim.layBottles()
  sim.monster.arrive = () => undefined
  const player = sim.players.get('p0')!
  const bottles = () => sim.supplies.items.filter(({ kind }) => isBottle(kind))
  return { sim, player, bottles }
}

function feed({ sim, player }: ReturnType<typeof start>, machine: number) {
  player.body = inFrontOfMachine(machine)
  sim.act('p0', { type: 'hold', kind: 'machine' })
  tick(sim, 6)
}

describe('the machine a bottle belongs to', () => {
  it.each(bottleNights.slice(1))('is open and somewhere else in the building than the bottle on night %i', (night) => {
    for (const seed of seeds) {
      for (const bottle of start(night, seed, 3).bottles()) {
        const machine = MACHINES[bottle.machine!]
        expect(isOpenOn(night, machine) && isMachineOn(night, machine)).toBe(true)
        expect(isTowerSpot(machine) && isTowerSpot(bottle)).toBe(false)
        if (!isTowerSpot(machine) && !isTowerSpot(bottle)) expect(machine.floor).not.toBe(bottle.floor)
      }
    }
  })

  it('is spread evenly over the machines on the first night, on every floor and in total', () => {
    const open = MACHINES.flatMap((machine, index) => (isMachineOn(1, machine) ? [index] : []))
    for (const seed of seeds) {
      for (const players of [1, 3, 7]) {
        const bottles = start(1, seed, players).bottles()
        const unevenness = (group: typeof bottles) => {
          const counts = open.map((index) => group.filter(({ machine }) => machine === index).length)
          expect(counts.reduce((sum, count) => sum + count)).toBe(group.length)
          return Math.max(...counts) - Math.min(...counts)
        }
        expect(unevenness(bottles)).toBeLessThanOrEqual(2)
        for (const group of Map.groupBy(bottles, ({ floor }) => floor).values()) expect(unevenness(group)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('is the tower for about half of the bottles once the tower is open, and every open machine gets some', () => {
    for (const night of bottleNights.slice(1).filter((each) => nightOn(each).stash !== 'tower')) {
      const sent = seeds.flatMap((seed) => start(night, seed, 3)).flatMap(({ sim, bottles }) => (sim.stash === 'tower' ? [] : bottles().map(({ machine }) => machine)))
      const share = sent.filter((machine) => machine === towerOn(night)).length / sent.length
      expect(share).toBeGreaterThan(0.35)
      expect(share).toBeLessThan(0.65)
      expect(new Set(sent).size).toBe(MACHINES.filter((machine) => isMachineOn(night, machine)).length)
    }
  })

  it('is the same when the same night is played again', () => {
    const night = start(3, 5)
    const before = night.bottles().map(({ machine }) => machine)
    night.sim.startNight(3)
    night.sim.layBottles()
    expect(night.bottles()).toHaveLength(before.length)
    expect(start(3, 5).bottles().map(({ machine }) => machine)).toEqual(before)
  })
})

describe('carrying bottles', () => {
  it('tells which machine a bottle belongs to when it is picked up', () => {
    const { sim, player, bottles } = start(3)
    const [bottle] = bottles()
    player.body = { floor: bottle.floor, x: bottle.x, z: bottle.z }
    sim.drain()
    sim.act('p0', { type: 'item', id: bottle.id })
    expect(sim.drain()).toContainEqual({ type: 'pickup', player: 'p0', kind: bottle.kind, note: 0, machine: bottle.machine })
    expect(sim.snapshot('p0').players[0].deliveries).toEqual([bottle.machine])
  })

  it('only gets rid of a bottle in its own machine', () => {
    const night = start(3)
    carry(night.player, ['can', 'socks', 'large'], TOWER)
    night.player.deliveries[0] = 1
    feed(night, 0)
    expect(night.sim.deposited).toBe(0)
    feed(night, TOWER)
    expect(night.player).toMatchObject({ bag: ['can', 'socks'], deliveries: [1] })
    feed(night, 1)
    expect(night.player).toMatchObject({ bag: ['socks'], deliveries: [] })
    expect(night.sim.deposited).toBe(2)
  })

  it('cannot feed a sack to the tower machine of another night', () => {
    const night = start(3)
    night.player.bag = ['sack']
    feed(night, towerOn(4))
    expect(night.sim.deposited).toBe(0)
    feed(night, TOWER)
    expect(night.player.bag).toEqual([])
  })

  it('cannot use the tower machine of another night', () => {
    const night = start(3)
    carry(night.player, ['can'], towerOn(4))
    feed(night, towerOn(4))
    expect(night.sim.deposited).toBe(0)
    expect(night.player.bag).toEqual(['can'])
  })

  it('keeps the machine when the bag is dropped, and forgets a bottle that is thrown', () => {
    const { sim, player } = start(3, 1, 2)
    carry(player, ['can', 'large', 'bottle'], TOWER)
    player.deliveries[0] = 0
    sim.act('p0', { type: 'throw', yaw: 0, pitch: 0 })
    expect(player).toMatchObject({ bag: ['large', 'bottle'], deliveries: [TOWER, TOWER] })
    const before = new Set(sim.supplies.items.map(({ id }) => id))
    sim.capture(player)
    expect(sim.supplies.items.filter(({ id }) => !before.has(id)).map(({ kind, machine }) => ({ kind, machine }))).toEqual([{ kind: 'large', machine: TOWER }, { kind: 'bottle', machine: TOWER }])
    expect(player).toMatchObject({ bag: [], deliveries: [] })
  })

  it('drops the bottles of somebody who bleeds out', () => {
    const { sim, player } = start(3, 1, 2)
    carry(player, ['socks'], 0)
    sim.capture(player)
    carry(player, ['can'], TOWER)
    player.bleed = 0.05
    const before = new Set(sim.supplies.items.map(({ id }) => id))
    tick(sim, 0.2)
    expect(player).toMatchObject({ status: 'dead', bag: [], deliveries: [] })
    expect(sim.supplies.items.filter(({ id }) => !before.has(id))).toMatchObject([{ kind: 'can', machine: TOWER }])
  })

  it('gives the bottles from his bike a machine too', () => {
    const { sim, player } = start(3)
    sim.monster.place(player.body, false)
    sim.monster.state = 'patrol'
    player.body = { floor: sim.monster.bike.floor, x: sim.monster.bike.x, z: sim.monster.bike.z }
    sim.theft.rob(player)
    expect(player.bag).toHaveLength(THEFT.bottles)
    expect(player.deliveries).toHaveLength(THEFT.bottles)
  })

  it('leaves spare bottles, so nobody has to visit every machine', () => {
    for (const night of bottleNights) expect(start(night).bottles().length).toBeGreaterThanOrEqual(start(night).sim.quota + SPARE_BOTTLES)
  })
})

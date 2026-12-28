import { describe, expect, it } from 'vitest'
import { type ItemKind, goods, pantValue } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { type TouchEvent, touchables } from '../../shared/objects/touch.ts'

const machine = touchables.find(({ kind }) => kind === 'vending')!
const [drink, battery, laptop] = goods.map((_, index) => index)

function createShopper(money: number, bag: ItemKind[] = []) {
  const sim = new Simulation(7)
  const player = sim.addPlayer('a', 'Ada')!
  sim.startNight(1)
  sim.money = money
  player.bag = bag
  player.body = { floor: machine.floor, x: machine.x + Math.sin(machine.yaw) * 0.8, z: machine.z + Math.cos(machine.yaw) * 0.8 }
  sim.drain()
  const buy = (choice: number, id = machine.id) => {
    sim.act('a', { type: 'buy', machine: id, choice })
    return sim.drain().filter((event): event is TouchEvent => event.type === 'touch')
  }
  return { sim, player, buy }
}

describe('a vending machine', () => {
  it('sells every good for its price and leaves nothing on the floor', () => {
    for (const [choice, { kind, price }] of goods.entries()) {
      const { sim, player, buy } = createShopper(price + 1)
      player.battery = 0.2
      const lying = sim.supplies.items.length
      expect(buy(choice), kind).toMatchObject([{ outcome: 'vendedItem', player: 'a' }])
      expect(sim.money).toBe(1)
      expect(sim.supplies.items).toHaveLength(lying)
      if (kind === 'battery') expect(player.battery).toBeCloseTo(0.7)
      else expect(player.bag).toEqual([kind])
    }
  })

  it.each([
    ['too little money', () => createShopper(goods[drink].price - 1), drink],
    ['one already carried', () => createShopper(100, ['laptop']), laptop],
    ['a full battery', () => createShopper(100), battery],
    ['an unknown good', () => createShopper(100), goods.length],
  ])('refuses %s without taking money', (_, open, choice) => {
    const { sim, player, buy } = open()
    const before = { money: sim.money, bag: [...player.bag] }
    expect(buy(choice)).toEqual([])
    expect({ money: sim.money, bag: player.bag }).toEqual(before)
  })

  it('refuses a player who is away, down or without power, and anything that is no machine', () => {
    const far = createShopper(100)
    far.player.body = { ...far.player.body, x: far.player.body.x + 6 }
    expect(far.buy(drink)).toEqual([])
    const down = createShopper(100)
    down.player.status = 'downed'
    expect(down.buy(drink)).toEqual([])
    const dark = createShopper(100)
    dark.sim.powered = false
    expect(dark.buy(drink)).toEqual([])
    const other = createShopper(100)
    expect(other.buy(drink, touchables.find(({ kind }) => kind === 'bin')!.id)).toEqual([])
    expect(other.buy(drink, 1e9)).toEqual([])
    expect([far, down, dark, other].map(({ sim }) => sim.money)).toEqual([100, 100, 100, 100])
  })

  it('still sells to a player with a bag full of bottles', () => {
    const { player, buy } = createShopper(100, Array.from({ length: 6 }, () => 'can' as const))
    player.battery = 0.1
    expect(buy(battery)).toHaveLength(1)
    expect(player.battery).toBeCloseTo(0.6)
  })

  it('gives the money back when the night is lost', () => {
    const { sim, player, buy } = createShopper(0)
    sim.money = goods[drink].price
    buy(drink)
    player.status = 'dead'
    sim.removePlayer('nobody')
    sim.startNight(1)
    expect(sim.money).toBe(0)
  })

  it('costs less than a night of bottles brings in', () => {
    for (const { price } of goods) expect(price).toBeLessThanOrEqual(7 * pantValue.bottle)
  })

  it('takes only whole choices from the network', () => {
    const message = (choice: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'buy', machine: machine.id, choice } }))
    expect(message(0)).not.toBeNull()
    for (const choice of [-1, 0.5, goods.length, '1', null]) expect(message(choice)).toBeNull()
  })
})

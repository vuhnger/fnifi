import { describe, expect, it } from 'vitest'
import { roomAt } from '../../shared/map/building.ts'
import { type GadgetKind, gadgetKinds, isBottle, isGadget } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { isInTower } from '../../shared/map/tower.ts'
import { heldTool, nextTool, useTool } from '../../src/game/player/tools.ts'
import { tick } from '../support/bot.ts'

const AIM = { yaw: 1, pitch: 0.2 }

function startWith(bag: GadgetKind[]) {
  const sim = new Simulation(7)
  sim.addPlayer('a', 'Ada')
  sim.startNight(1)
  sim.drain()
  sim.mercy = true
  const player = sim.players.get('a')!
  player.bag = bag
  return { sim, player }
}

const laptopStates = (events: GameEvent[]) => events.flatMap((event) => (event.type === 'laptop' ? [event.state] : []))

describe('the toolbar', () => {
  it('skips the slots that are empty and goes back to the bottles when a gadget is used up', () => {
    expect(nextTool('bottle', 1, ['bottle', 'laptop'])).toBe('laptop')
    expect(nextTool('laptop', 1, ['bottle', 'laptop'])).toBe('bottle')
    expect(nextTool('bottle', -1, ['drink', 'laptop'])).toBe('laptop')
    expect(nextTool('bottle', 1, [])).toBe('bottle')
    expect(heldTool('laptop', ['bottle'])).toBe('bottle')
  })

  it('throws cava from its own slot, never as an empty bottle', () => {
    expect(useTool('cava', { status: 'active', recovering: false, laden: false, bag: ['can', 'cava'] }, AIM)).toEqual({ type: 'cava', yaw: AIM.yaw })
    expect(useTool('bottle', { status: 'active', recovering: false, laden: false, bag: ['cava'] }, AIM)).toBeNull()
  })

  it('throws the printed bottle from its own slot, never as an empty bottle', () => {
    expect(useTool('printed', { status: 'active', recovering: false, laden: false, bag: ['can', 'printed'] }, AIM)).toEqual({ type: 'printed', yaw: AIM.yaw })
    expect(useTool('bottle', { status: 'active', recovering: false, laden: false, bag: ['printed'] }, AIM)).toBeNull()
  })

  it('throws a bottle, puts the MacBook down and drinks only when down', () => {
    expect(useTool('bottle', { status: 'active', recovering: false, laden: false, bag: ['can'] }, AIM)).toEqual({ type: 'throw', ...AIM })
    expect(useTool('bottle', { status: 'active', recovering: false, laden: false, bag: ['drink'] }, AIM)).toBeNull()
    expect(useTool('laptop', { status: 'active', recovering: false, laden: false, bag: ['laptop'] }, AIM)).toEqual({ type: 'place', yaw: AIM.yaw })
    expect(useTool('drink', { status: 'active', recovering: false, laden: false, bag: ['drink'] }, AIM)).toBeNull()
    expect(useTool('bottle', { status: 'downed', recovering: false, laden: false, bag: ['drink'] }, AIM)).toEqual({ type: 'drink' })
    expect(useTool('bottle', { status: 'downed', recovering: true, laden: false, bag: ['drink'] }, AIM)).toBeNull()
  })
})

describe('the energy drink', () => {
  it('gets a player who is alone back up once, away from him', () => {
    const { sim, player } = startWith(['drink'])
    sim.capture(player)
    expect(sim.phase).toBe('playing')
    expect(player.status).toBe('downed')
    sim.act('a', { type: 'drink' })
    tick(sim, 2)
    expect(player.status).toBe('active')
    expect(player.bag).toEqual([])
    sim.capture(player)
    expect(sim.phase).toBe('lost')
  })

  it('is not spent while he lets a lone player go for free', () => {
    const { sim, player } = startWith(['drink'])
    sim.mercy = false
    sim.capture(player)
    sim.act('a', { type: 'drink' })
    expect(player.status).toBe('downed')
    tick(sim, 8)
    expect(player).toMatchObject({ status: 'active', bag: ['drink'] })
  })

  it('does nothing for a player who stands, and the night is lost when nobody drinks', () => {
    const { sim, player } = startWith(['drink'])
    sim.act('a', { type: 'drink' })
    expect(player.bag).toEqual(['drink'])
    sim.capture(player)
    sim.monster.arrive = () => undefined
    tick(sim, player.bleed + 1)
    expect(sim.phase).toBe('lost')
  })
})

describe('the MacBook', () => {
  it('draws him to where it was put down', () => {
    const { sim, player } = startWith(['laptop'])
    sim.act('a', { type: 'place', yaw: 0 })
    expect(player.bag).toEqual([])
    const [laptop] = sim.snapshot('a').laptops
    expect(laptop).toMatchObject({ floor: player.body.floor })
    sim.monster.body = { floor: laptop.floor, x: laptop.x, z: laptop.z }
    sim.monster.state = 'patrol'
    sim.drain()
    tick(sim, 0.1)
    expect(laptopStates(sim.drain())).toEqual(['smashed'])
    expect(sim.snapshot('a').laptops).toEqual([])
  })

  it('calls until the battery is empty', () => {
    const { sim } = startWith(['laptop'])
    sim.monster.arrive = () => undefined
    sim.act('a', { type: 'place', yaw: 0 })
    const states: string[] = []
    for (let second = 0; second < 24; second++) {
      tick(sim, 1)
      states.push(...laptopStates(sim.drain()))
    }
    expect(states.filter((state) => state === 'calling').length).toBeGreaterThan(10)
    expect(states.at(-1)).toBe('dead')
  })
})

describe('the gadgets in the building', () => {
  it('lie mostly in the tower once it is open', () => {
    const sim = new Simulation(5)
    for (const id of ['a', 'b', 'c']) sim.addPlayer(id, id)
    sim.startNight(2)
    for (const kind of gadgetKinds) {
      const spots = sim.supplies.items.filter((item) => item.kind === kind)
      expect(spots.filter((spot) => isInTower(roomAt(spot.floor, spot.x, spot.z)!)).length).toBeGreaterThan(spots.length / 2)
    }
  })

  it.each([1, 2, 3, 4, 5])('include twice as many energy drinks and MacBooks as cameras and UV lamps on night %i', (night) => {
    for (const size of [1, 3, 5]) {
      const sim = new Simulation(5)
      for (let i = 0; i < size; i++) sim.addPlayer(`p${i}`, `p${i}`)
      sim.startNight(night)
      const count = (...kinds: GadgetKind[]) => sim.supplies.items.filter((item) => isGadget(item.kind) && kinds.includes(item.kind)).length
      const others = count('camera', 'uvLamp')
      expect(others).toBeGreaterThan(0)
      expect([count('drink'), count('laptop')]).toEqual([others * 2, others * 2])
    }
  })

  it('take no room from the bottles, and each player carries one of each', () => {
    const { sim, player } = startWith(['drink', 'laptop'])
    sim.layBottles()
    const take = (accepts: (kind: (typeof sim.supplies.items)[number]['kind']) => boolean) => {
      const item = sim.supplies.items.find(({ kind }) => accepts(kind))!
      player.body = { floor: item.floor, x: item.x, z: item.z }
      sim.act('a', { type: 'item', id: item.id })
    }
    for (let count = 0; count < 6; count++) take(isBottle)
    expect(player.bag.filter(isBottle)).toHaveLength(6)
    sim.drain()
    take(isGadget)
    expect(player.bag).toHaveLength(8)
    expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'full', player: 'a' }))
  })
})

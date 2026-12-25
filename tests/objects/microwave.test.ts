import { describe, expect, it } from 'vitest'
import { MACHINE, MICROWAVE, SOCKS } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { distancesFrom } from '../../shared/map/nav.ts'
import { MICROWAVE_LOAD_SECONDS, MICROWAVE_SECONDS } from '../../shared/game/rules.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import { stow } from '../../shared/player/deliveries.ts'
import type { Body } from '../../shared/map/world.ts'
import { bottleNights } from '../support/nights.ts'

const FRONT = { floor: MICROWAVE.floor, x: MICROWAVE.x, z: MICROWAVE.z + 1 }
const LOBBY = { floor: 0, x: 92, z: 8 }

function playing(names: string[], night = 1, seed = 7) {
  const sim = new Simulation(seed)
  for (const name of names) sim.addPlayer(name, name)
  sim.startNight(night)
  sim.drain()
  return { sim, players: names.map((name) => sim.players.get(name)!) }
}

function run(sim: Simulation, seconds: number, until: () => boolean = () => false) {
  let time = 0
  for (; time < seconds && !until(); time += 0.05) sim.update(0.05)
  return time
}

function takeSocks(sim: Simulation, player: Player) {
  sim.removeItem(sim.items.find(({ kind }) => kind === 'socks')!.id)
  player.bag.push('socks')
}

function load(sim: Simulation, player: Player) {
  player.body = { ...player.body, ...FRONT }
  sim.act(player.id, { type: 'hold', kind: 'microwave' })
  run(sim, MICROWAVE_LOAD_SECONDS + 0.1)
}

function summon(sim: Simulation, player: Player) {
  takeSocks(sim, player)
  load(sim, player)
  run(sim, MICROWAVE_SECONDS + 0.1)
}

const away = (player: Player, body: Body) => { player.body = { ...player.body, ...body } }
const gapTo = (sim: Simulation, at: Body) => Math.hypot(sim.monster.body.x - at.x, sim.monster.body.z - at.z)

describe('the socks', () => {
  it('lie within reach of the microwave every night, one pair', () => {
    for (const night of bottleNights) {
      const { sim, players: [ada] } = playing(['ada'], night, night)
      const socks = sim.items.filter(({ kind }) => kind === 'socks')
      expect(socks).toHaveLength(1)
      away(ada, FRONT)
      sim.act('ada', { type: 'item', id: socks[0].id })
      expect(ada.bag).toEqual(['socks'])
      load(sim, ada)
      expect(sim.microwave.view().stage).toBe('running')
    }
  })

  it('go back to the counter when he catches the one who carries them', () => {
    const { sim, players: [ada] } = playing(['ada'])
    takeSocks(sim, ada)
    away(ada, LOBBY)
    sim.capture(ada)
    expect(sim.items.find(({ kind }) => kind === 'socks')).toMatchObject(SOCKS)
  })

  it('are not a bottle the machine takes', () => {
    const { sim, players: [ada] } = playing(['ada'])
    takeSocks(sim, ada)
    away(ada, { floor: 0, x: MACHINE.x + 1.2, z: MACHINE.z })
    sim.act('ada', { type: 'hold', kind: 'machine' })
    expect(ada.hold).toBeNull()
    stow(ada, { kind: 'can', machine: 0 })
    sim.act('ada', { type: 'hold', kind: 'machine' })
    run(sim, 3)
    expect(ada.bag).toEqual(['socks'])
    expect(sim.deposited).toBe(1)
  })
})

describe('the microwave', () => {
  it('takes only socks, needs power and pings after its time', () => {
    const { sim, players: [ada] } = playing(['ada'])
    load(sim, ada)
    expect(sim.microwave.view().stage).toBe('empty')
    takeSocks(sim, ada)
    load(sim, ada)
    expect(ada.bag).toEqual([])
    expect(sim.microwave.view().stage).toBe('running')
    sim.powered = false
    run(sim, MICROWAVE_SECONDS)
    expect(sim.microwave.view().stage).toBe('running')
    sim.powered = true
    sim.drain()
    run(sim, MICROWAVE_SECONDS)
    expect(sim.microwave.view()).toEqual({ stage: 'done', left: 0, wanted: true })
    expect(sim.drain()).toContainEqual({ type: 'microwave', state: 'done' })
  })

  it.each([1, ...bottleNights.slice(-2)])('brings him to the canteen on night %i, even before he was due', (night) => {
    const { sim, players: [ada] } = playing(['ada'], night)
    expect(sim.monster.state).toBe('absent')
    summon(sim, ada)
    expect(sim.monster.state).not.toBe('absent')
    away(ada, { floor: 1, x: LOBBY.x, z: LOBBY.z })
    ada.status = 'hidden'
    ada.locker = lockers.findIndex(({ floor }) => floor === 1)
    sim.drain()
    const seconds = run(sim, 90, () => !sim.microwave.view().wanted)
    expect(seconds).toBeLessThan(60)
    expect(gapTo(sim, MICROWAVE)).toBeLessThan(3)
    expect(sim.microwave.view().stage).toBe('empty')
    expect(sim.drain()).toContainEqual({ type: 'microwave', state: 'returned' })
    expect(sim.monster.state).toBe('retreat')
  })

  it('makes him faster than on any ordinary chase', () => {
    const { sim, players: [ada] } = playing(['ada'])
    summon(sim, ada)
    away(ada, { floor: 1, x: LOBBY.x, z: LOBBY.z })
    let fastest = 0
    for (let time = 0; time < 10; time += 0.05) {
      const before = { ...sim.monster.body }
      sim.update(0.05)
      if (before.floor === sim.monster.body.floor) fastest = Math.max(fastest, gapTo(sim, before) / 0.05)
    }
    expect(fastest).toBeGreaterThan(sim.rules.ride * 1.15)
  })

  it('lets a player carry the socks away and lead him along', () => {
    const { sim, players: [ada, bob] } = playing(['ada', 'bob'])
    summon(sim, ada)
    load(sim, ada)
    expect(ada.bag).toEqual(['socks'])
    away(ada, { floor: 0, x: LOBBY.x, z: LOBBY.z })
    away(bob, { floor: 1, x: LOBBY.x, z: LOBBY.z })
    const before = distancesFrom(sim.monster.body).to(ada.body)
    run(sim, 3)
    expect(sim.microwave.view().wanted).toBe(true)
    expect(distancesFrom(sim.monster.body).to(ada.body)).toBeLessThan(before - 6)
  })

  it('is satisfied when he catches whoever carries them', () => {
    const { sim, players: [ada] } = playing(['ada', 'bob'])
    summon(sim, ada)
    load(sim, ada)
    stow(ada, { kind: 'can', machine: 0 })
    sim.capture(ada)
    expect(sim.microwave.view().wanted).toBe(false)
    expect(ada.bag).not.toContain('socks')
    expect(sim.items.some(({ kind }) => kind === 'socks')).toBe(false)
    expect(sim.drain()).toContainEqual({ type: 'microwave', state: 'returned' })
  })

  it('finds the thief in a locker', () => {
    const { sim, players: [ada] } = playing(['ada', 'bob'])
    summon(sim, ada)
    load(sim, ada)
    const locker = lockers.findIndex(({ floor }) => floor === 0)
    away(ada, { floor: 0, x: lockers[locker].x + Math.sin(lockers[locker].yaw) * 0.7, z: lockers[locker].z + Math.cos(lockers[locker].yaw) * 0.7 })
    ada.status = 'hidden'
    ada.locker = locker
    run(sim, 90, () => ada.status === 'downed')
    expect(ada.status).toBe('downed')
  })

  it('starts empty the next night', () => {
    const { sim, players: [ada] } = playing(['ada'])
    summon(sim, ada)
    sim.startNight(2)
    expect(sim.microwave.view()).toEqual({ stage: 'empty', left: 0, wanted: false })
    expect(sim.items.filter(({ kind }) => kind === 'socks')).toHaveLength(1)
  })
})

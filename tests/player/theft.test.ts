import { describe, expect, it } from 'vitest'
import { EXIT } from '../../shared/map/building.ts'
import { ARRIVAL, GATE_FRONT } from '../../shared/map/universe.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { BAG_SIZE, NIGHT_SECONDS, SPEED, THEFT, isBottle } from '../../shared/game/rules.ts'
import { nightRules } from '../support/nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import type { Body } from '../../shared/map/world.ts'
import { carry } from '../support/bot.ts'
import { LOBBY } from '../support/places.ts'
import { runUntil } from '../support/run.ts'

const FAR = { floor: 0, x: 60, z: 8 }

function playing(names: string[], night = 1, seed = 7) {
  const sim = new Simulation(seed)
  for (const name of names) sim.addPlayer(name, name)
  sim.startNight(night)
  sim.drain()
  const players = names.map((name) => sim.players.get(name)!)
  for (const player of players) move(player, LOBBY)
  return { sim, players }
}

const move = (player: Player, body: Body) => { player.body = { ...player.body, ...body } }
const countBottles = (player: Player) => player.bag.filter(isBottle).length
const theftActs = (events: GameEvent[]) => events.flatMap((event) => (event.type === 'theft' ? [event.act] : []))

function leaveBike(sim: Simulation, monsterAt: Body = FAR) {
  sim.monster.place(monsterAt, false)
  sim.monster.bike = { ...LOBBY, yaw: 0 }
}

function hold(sim: Simulation, player: Player, seconds = THEFT.holdSeconds + 0.1) {
  sim.act(player.id, { type: 'hold', kind: 'bike' })
  runUntil(sim, seconds)
}

function rob(sim: Simulation, player: Player, monsterAt?: Body) {
  leaveBike(sim, monsterAt)
  sim.theft.rob(player)
}

function hide(player: Player) {
  const locker = lockers.find(({ floor }) => floor === 0)!
  move(player, { floor: locker.floor, x: locker.x, z: locker.z })
  player.status = 'hidden'
  player.locker = locker.id
}

describe('stealing from his bike', () => {
  it('gives three bottles for a full hold and nothing for a short one', () => {
    const { sim, players: [ada] } = playing(['ada'])
    leaveBike(sim)
    hold(sim, ada, THEFT.holdSeconds / 2)
    expect(countBottles(ada)).toBe(0)
    runUntil(sim, THEFT.holdSeconds / 2 + 0.1)
    expect(countBottles(ada)).toBe(THEFT.bottles)
    expect(sim.snapshot().bike.isLooted).toBe(true)
  })

  it('has him waiting by the gate when the thief flees into space', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    move(ada, ARRIVAL)
    const waits = () => Math.hypot(sim.monster.body.x - GATE_FRONT.x, sim.monster.body.z - GATE_FRONT.z) < 1.5
    expect(runUntil(sim, 40, waits)).toBeLessThan(40)
    expect(ada.status).toBe('active')
  })

  it('never gives more than the bag has room for', () => {
    const { sim, players: [ada] } = playing(['ada'])
    carry(ada, Array.from({ length: BAG_SIZE - 1 }, () => 'can'))
    leaveBike(sim)
    hold(sim, ada)
    expect(ada.bag).toHaveLength(BAG_SIZE)
    const full = playing(['ada'])
    carry(full.players[0], Array.from({ length: BAG_SIZE }, () => 'can'))
    leaveBike(full.sim)
    full.sim.act('ada', { type: 'hold', kind: 'bike' })
    expect(full.players[0].hold).toBeNull()
  })

  it('counts no gadgets against the room for bottles', () => {
    const { sim, players: [ada] } = playing(['ada'])
    carry(ada, ['drink', 'laptop', ...Array.from({ length: BAG_SIZE - THEFT.bottles }, () => 'can' as const)])
    leaveBike(sim)
    hold(sim, ada)
    expect(countBottles(ada)).toBe(BAG_SIZE)
    expect(ada.bag).toEqual(expect.arrayContaining(['drink', 'laptop']))
  })

  it('works only next to a bike he has left', () => {
    const { sim, players: [ada] } = playing(['ada'])
    sim.act('ada', { type: 'hold', kind: 'bike' })
    expect(ada.hold).toBeNull()
    leaveBike(sim)
    sim.monster.riding = true
    sim.act('ada', { type: 'hold', kind: 'bike' })
    expect(ada.hold).toBeNull()
    sim.monster.riding = false
    move(ada, { ...LOBBY, x: LOBBY.x + 5 })
    sim.act('ada', { type: 'hold', kind: 'bike' })
    expect(ada.hold).toBeNull()
  })

  it('works once until he has ridden off again', () => {
    const { sim, players: [ada, bo] } = playing(['ada', 'bo'])
    rob(sim, ada)
    expect(sim.theft.accepts(bo)).toBe(false)
    move(ada, EXIT)
    move(bo, EXIT)
    sim.monster.abandonHunt()
    sim.monster.place(FAR, true)
    sim.monster.bike = { ...FAR, yaw: 0 }
    runUntil(sim, 0.1)
    expect(sim.theft.isLooted).toBe(false)
  })
})

describe('the hunt for the thief', () => {
  it('begins with silence and then one scream', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    const start = { ...sim.monster.body }
    runUntil(sim, THEFT.silenceSeconds - 0.2)
    expect(theftActs(sim.drain())).toEqual(['taken'])
    expect(sim.monster.body).toMatchObject(start)
    expect(sim.monster.view().berserk).toBe(false)
    runUntil(sim, 0.5)
    expect(theftActs(sim.drain())).toEqual(['scream'])
    expect(sim.monster.view()).toMatchObject({ berserk: true, state: 'chase', target: 'ada' })
  })

  it('is faster than every ordinary chase on foot and slower than a sprint', () => {
    for (const { run: ordinary } of nightRules) expect(THEFT.speed).toBeGreaterThan(ordinary)
    expect(THEFT.speed).toBeLessThan(SPEED.sprint)
  })

  it('passes a closer teammate and takes the thief', () => {
    const { sim, players: [ada, bo] } = playing(['ada', 'bo'])
    rob(sim, ada, { ...LOBBY, x: LOBBY.x - 20 })
    move(bo, { ...LOBBY, x: LOBBY.x - 19 })
    runUntil(sim, 30, () => ada.status !== 'active')
    expect(ada.status).not.toBe('active')
    expect(bo.status).toBe('active')
  })

  it('does not turn for noise', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    runUntil(sim, THEFT.silenceSeconds + 0.2)
    sim.monster.hear({ ...FAR, x: FAR.x - 10 }, 60)
    runUntil(sim, 0.5)
    expect(sim.monster.view()).toMatchObject({ state: 'chase', target: 'ada' })
  })

  it('does not turn for a laptop', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    runUntil(sim, THEFT.silenceSeconds + 0.2)
    ada.bag.push('laptop')
    sim.act('ada', { type: 'place', yaw: 0 })
    runUntil(sim, 2)
    expect(sim.monster.view()).toMatchObject({ berserk: true, state: 'chase', target: 'ada' })
  })

  it('pulls the thief out of a locker', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    hide(ada)
    runUntil(sim, 60, () => ada.status !== 'hidden')
    runUntil(sim, 1)
    expect(ada.locker).toBeNull()
    expect(sim.monster.state).toBe('attack')
  })

  it('is held up only briefly by a thrown bottle', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    runUntil(sim, THEFT.silenceSeconds + 0.5)
    sim.monster.stun()
    runUntil(sim, THEFT.stunSeconds - 0.2)
    expect(sim.monster.state).toBe('stunned')
    runUntil(sim, 0.6)
    expect(sim.monster.view()).toMatchObject({ state: 'chase', target: 'ada' })
  })

  it('ends when the thief is caught, and he takes no one else for it', () => {
    const { sim, players: [ada] } = playing(['ada', 'bo'])
    rob(sim, ada)
    runUntil(sim, 60, () => ada.status !== 'active')
    runUntil(sim, 0.1)
    expect(sim.monster.view().berserk).toBe(false)
  })

  it('ends when the thief leaves the game', () => {
    const { sim, players: [ada] } = playing(['ada', 'bo'])
    rob(sim, ada)
    runUntil(sim, THEFT.silenceSeconds + 0.5)
    sim.removePlayer(ada.id)
    runUntil(sim, 0.1)
    expect(sim.monster.view()).toMatchObject({ berserk: false, state: 'retreat' })
  })

  it('ends at the limit, and then he hears and rides like before', () => {
    const { sim, players: [ada] } = playing(['ada'])
    rob(sim, ada)
    const flee = () => { sim.monster.place(FAR, false); return false }
    runUntil(sim, THEFT.silenceSeconds + THEFT.limitSeconds - 1, flee)
    expect(sim.monster.view().berserk).toBe(true)
    runUntil(sim, 1.2, flee)
    expect(theftActs(sim.drain())).toEqual(['taken', 'scream', 'calm'])
    expect(sim.monster.view()).toMatchObject({ berserk: false, target: null })
    move(ada, { floor: 2, x: 92, z: 8 })
    runUntil(sim, 200, () => sim.monster.riding)
    expect(sim.monster.riding).toBe(true)
  })
})

describe('leaving the bike', () => {
  it.each([1, 3])('happens a couple of times during night %i when nobody disturbs him', (night) => {
    const { sim, players: [ada] } = playing(['ada'], night)
    let isRiding = false
    let left = 0
    runUntil(sim, NIGHT_SECONDS, () => {
      ada.status = 'away'
      if (isRiding && !sim.monster.riding) left++
      isRiding = sim.monster.riding
      return false
    })
    expect(left).toBeGreaterThanOrEqual(2)
  })
})

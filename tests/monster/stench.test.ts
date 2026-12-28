import { describe, expect, it } from 'vitest'
import { LAST_NIGHT } from '../../shared/game/nights.ts'
import { NIGHT_SECONDS, STENCH } from '../../shared/game/rules.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { listSiteRooms } from '../../shared/objectives/sites.ts'
import { BLISS, BLISS_DOOR, DOORSTEP, isInBliss } from '../../shared/map/bliss.ts'
import { destinations } from '../../shared/monster/walker.ts'
import { createTeam } from '../support/team.ts'
import { runAndDrain } from '../support/run.ts'
import { LOBBY } from '../support/places.ts'

const INSIDE = { floor: BLISS.floor, x: 78.85, z: 8 }
const DEEP = { floor: BLISS.floor, x: 75, z: 5.4 }
const STEP = 0.05

function playing(names: string[], seed = 4) {
  const sim = new Simulation(seed)
  names.forEach((name) => sim.addPlayer(name, name))
  sim.startNight(3)
  sim.monster.arrive = () => undefined
  sim.world.doorOpen[BLISS_DOOR.id] = true
  sim.drain()
  return { sim, players: names.map((name) => sim.players.get(name)!) }
}

function besieged(state: 'charge' | 'hunt' | 'attack', size: number) {
  const { sim } = createTeam(size, 1, SURGEON_NIGHT)
  sim.world.doorOpen[BLISS_DOOR.id] = true
  const players = sim.standing()
  for (const player of players) player.body = { ...INSIDE, z: 9.3 }
  Object.assign(sim.surgeon, { body: { ...DOORSTEP }, yaw: Math.PI, state, target: players[0].id, switchIn: 60 })
  return { sim, players }
}

describe('the stench in Bliss', () => {
  it('has a room with a doorstep outside it and no objective in it', () => {
    expect(isInBliss(INSIDE)).toBe(true)
    expect(isInBliss(DEEP)).toBe(true)
    expect(isInBliss(DOORSTEP)).toBe(false)
    expect(destinations).not.toContain(BLISS)
    for (const kind of ['switch', 'clock', 'phone', 'release'] as const) expect(listSiteRooms(kind, LAST_NIGHT)).not.toContain(BLISS)
  })

  it('builds up inside, makes the player cough and wears off slowly outside', () => {
    const { sim, players } = playing(['ada'])
    const [ada] = players
    ada.body = { ...DEEP }
    expect(runAndDrain(sim, STENCH.fillSeconds * STENCH.coughAt - 1).some((event) => event.type === 'cough')).toBe(false)
    expect(runAndDrain(sim, 3).some((event) => event.type === 'cough')).toBe(true)
    const level = sim.snapshot().players[0].stench
    expect(level).toBeGreaterThan(STENCH.coughAt)
    ada.body = { ...DOORSTEP }
    runAndDrain(sim, 3)
    expect(ada.stench).toBeLessThan(level)
    expect(ada.stench).toBeGreaterThan(level - 0.1)
    ada.body = { ...DEEP }
    runAndDrain(sim, (1 - level) * STENCH.fillSeconds + 4)
    expect(ada.status).toBe('downed')
  })

  it('knocks a lone player out through the door, and kills on the second time', () => {
    const { sim, players } = playing(['ada'])
    const [ada] = players
    ada.body = { ...DEEP }
    expect(runAndDrain(sim, STENCH.fillSeconds + 1)).toContainEqual({ type: 'fainted', player: 'ada', fatal: false })
    expect(ada.body).toEqual(DOORSTEP)
    runAndDrain(sim, 10)
    expect(ada.status).toBe('active')
    ada.body = { ...DEEP }
    expect(runAndDrain(sim, STENCH.fillSeconds)).toContainEqual({ type: 'fainted', player: 'ada', fatal: true })
    expect(sim.phase).toBe('lost')
    expect(sim.snapshot().loss).toBe('fainted')
  })

  it('leaves a fainted teammate outside the door, where another can help', () => {
    const { sim, players } = playing(['ada', 'grace'])
    const [ada, grace] = players
    ada.body = { ...DEEP }
    runAndDrain(sim, STENCH.fillSeconds + 1)
    expect(ada.status).toBe('downed')
    expect(ada.body).toEqual(DOORSTEP)
    expect(grace.stench).toBe(0)
    grace.body = { ...DOORSTEP, x: DOORSTEP.x + 1 }
    sim.act('grace', { type: 'hold', kind: 'revive', player: 'ada' })
    runAndDrain(sim, 8)
    expect(ada.status).toBe('active')
    expect(ada.stench).toBeGreaterThan(0.5)
  })

  it('ends a team that waits out the night there together', () => {
    const { sim, players } = playing(['ada', 'grace', 'linus'])
    let seconds = 0
    while (sim.phase === 'playing' && seconds < NIGHT_SECONDS) {
      for (const player of players) if (player.status === 'active') player.body = { ...DEEP }
      runAndDrain(sim, 1)
      seconds++
    }
    expect(sim.phase).toBe('lost')
    expect(sim.snapshot().loss).toBe('fainted')
    expect(seconds).toBeLessThan(STENCH.fillSeconds * 2)
  })

  it('does not let a player who steps out for breath stay in there most of the time', () => {
    const { sim, players } = playing(['ada'])
    const [ada] = players
    let inside = 0
    const total = 240
    ada.body = { ...DEEP }
    runAndDrain(sim, total, () => {
      if (ada.stench > 0.95) ada.body = { ...DOORSTEP }
      else if (ada.stench < 0.7) ada.body = { ...DEEP }
      if (isInBliss(ada.body)) inside += STEP
    })
    expect(ada.status).toBe('active')
    expect(inside).toBeLessThan(total / 2)
  })

  it('lets coughs be heard by Pantemannen in the corridor', () => {
    const { sim, players } = playing(['ada'])
    players[0].body = { ...INSIDE }
    players[0].stench = STENCH.coughAt
    const heard: number[] = []
    sim.monster.hear = (_, radius) => heard.push(radius) && undefined
    runAndDrain(sim, 1)
    expect(heard).toContain(STENCH.noise)
  })

  it('stops a chase at the door and never lets him in', () => {
    let chased = 0
    let gaveUp = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { sim, players } = playing(['ada'], seed)
      const [ada] = players
      ada.body = { ...DOORSTEP, x: DOORSTEP.x + 0.3 }
      sim.monster.place({ ...DOORSTEP, x: 82, z: 16 }, false)
      sim.monster.hear(ada.body, STENCH.noise)
      runAndDrain(sim, 1)
      if (sim.snapshot().monster.state === 'chase') chased++
      ada.body = { ...INSIDE }
      const events = runAndDrain(sim, STENCH.fillSeconds - 3, () => {
        expect(isInBliss(sim.monster.body)).toBe(false)
        expect(ada.status).toBe('active')
      })
      if (events.some((event) => event.type === 'escaped')) gaveUp++
    }
    expect(chased).toBeGreaterThan(6)
    expect(gaveUp).toBe(chased)
  })

  it.each([1, 3])('keeps the Surgeon out too, whatever he is doing, with %i in the room', (size) => {
    for (const state of ['charge', 'hunt', 'attack'] as const) {
      const { sim, players } = besieged(state, size)
      const events = runAndDrain(sim, STENCH.fillSeconds - 3, () => expect(isInBliss(sim.surgeon.body)).toBe(false))
      expect(events.some((event) => event.type === 'surgeon' && event.act === 'hit')).toBe(false)
      for (const player of players) expect(player).toMatchObject({ status: 'active', wounded: 0, drugged: 0 })
    }
  })

  it('has no traps in it, however often the players walk there', () => {
    const { sim, players } = besieged('hunt', 1)
    Object.assign(players[0], { body: { ...DEEP }, speed: 2 })
    sim.surgeon.update = () => undefined
    for (let i = 0; i < 20; i++) sim.traps.update(1)
    players[0].body = { ...LOBBY }
    expect(sim.traps.busiestSpot()).toBeNull()
  })
})

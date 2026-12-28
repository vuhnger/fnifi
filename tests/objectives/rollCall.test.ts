import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { START, roomAt } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { createRegion } from '../../shared/map/nav.ts'
import { SPACE_GATE } from '../../shared/map/universe.ts'
import { inRoom } from '../../shared/objectives/objective.ts'
import { listRegisters } from '../../shared/objectives/registers.ts'
import { canUse, standAt } from '../../shared/objectives/sites.ts'
import { ROLL_CALL, SPEED } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import type { Body } from '../../shared/map/world.ts'
import { listGoals } from '../../src/game/player/guide.ts'
import { strings } from '../../src/locales/strings.ts'
import { describeTask } from '../../src/ui/hud/task.ts'
import { carry } from '../support/bot.ts'
import { createTeam } from '../support/team.ts'

const STEP = 0.1
const REACTION_SECONDS = 1
const SECONDS = { alone: ROLL_CALL.names.alone * ROLL_CALL.nameSeconds, together: ROLL_CALL.names.together * ROLL_CALL.nameSeconds }

const getObjective = (sim: Simulation) => sim.snapshot().objective!
const getRoll = (sim: Simulation) => getObjective(sim).roll!
const put = (sim: Simulation, id: string, { floor, x, z }: Body) => Object.assign(sim.players.get(id)!, { body: { floor, x, z }, hold: null })

function run(sim: Simulation, seconds: number, each: () => void = () => undefined) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds && sim.objectives.current; time += STEP) {
    each()
    sim.update(STEP)
    events.push(...sim.drain())
  }
  return events
}

const acts = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'roll' ? [event.act] : []))
const isCompleted = (events: readonly GameEvent[]) => events.some((event) => event.type === 'objective' && event.state === 'completed')

function opened(size: number, seed = 1) {
  const { sim } = createTeam(size, seed, 4)
  sim.monster.arrive = () => undefined
  expect(sim.objectives.launch('rollcall')).toBe(true)
  const [site] = getObjective(sim).sites
  for (const { id } of sim.standing()) put(sim, id, standAt(site))
  sim.act('p0', { type: 'hold', kind: 'objective', site: site.id })
  run(sim, ROLL_CALL.openSeconds + STEP)
  expect(getRoll(sim).isOpen).toBe(true)
  return { sim, site }
}

describe('the register', () => {
  it.each([4, 5])('lies in several reachable rooms with a place to hide on night %i', (night) => {
    const registers = listRegisters(night)
    const isReachable = createRegion(START)
    expect(registers.length).toBeGreaterThan(5)
    for (const register of registers) {
      expect(isReachable(standAt(register)), register.room).toBe(true)
      expect(canUse(standAt(register), register), register.room).toBe(true)
      expect(lockers.some((locker) => inRoom(locker, register)), register.room).toBe(true)
    }
  })
})

describe('the roll call', () => {
  it.each([[1, SECONDS.alone], [3, SECONDS.together]])('takes %i players about %d seconds', (size, seconds) => {
    const { sim } = opened(size)
    const before = sim.elapsed
    expect(isCompleted(run(sim, 60))).toBe(true)
    expect(sim.elapsed - before).toBeGreaterThan(seconds - 1)
    expect(sim.elapsed - before).toBeLessThan(seconds + 1)
  })

  it('calls the players first and ends with a name answered from a seat nobody sits in', () => {
    const { sim, site } = opened(2)
    expect(getRoll(sim)).toMatchObject({ names: ['P0', 'P1'], total: ROLL_CALL.names.together })
    const events = run(sim, 60)
    expect(acts(events).filter((act) => act === 'called')).toHaveLength(ROLL_CALL.names.together - 1)
    expect(acts(events).at(-1)).toBe('answered')
    const answer = events.find((event) => event.type === 'roll' && event.act === 'answered') as Extract<GameEvent, { type: 'roll' }>
    expect(roomAt(answer.floor, answer.x, answer.z)?.id).toBe(site.room)
    for (const { body } of sim.standing()) expect(Math.hypot(body.x - answer.x, body.z - answer.z)).toBeGreaterThan(ROLL_CALL.seatDistance)
  })

  it('leaves somebody in the seat the last answer came from', () => {
    const { sim, site } = opened(2)
    expect(sim.snapshot('p0').oddities).toEqual([])
    let answer: GameEvent | undefined
    for (let time = 0; time < 60 && !answer; time += 0.1) answer = run(sim, 0.1).find((event) => event.type === 'roll' && event.act === 'answered')
    const [sleeper, ...others] = sim.snapshot('p0').oddities.filter(({ kind }) => kind === 'sleeper')
    expect(others).toEqual([])
    expect(sleeper).toMatchObject({ floor: site.floor, variant: 1 })
    const { x, z } = answer as Extract<GameEvent, { type: 'roll' }>
    expect(Math.hypot(sleeper.x - x, sleeper.z - z)).toBeLessThan(0.02)
  })

  it('stands still while somebody is out of the room and keeps what was called', () => {
    const { sim, site } = opened(2)
    run(sim, 10)
    const { index } = getRoll(sim)
    expect(index).toBeGreaterThan(1)
    put(sim, 'p1', START)
    expect(acts(run(sim, 12))).toEqual([])
    expect(getRoll(sim)).toMatchObject({ index, missing: ['p1'] })
    put(sim, 'p1', standAt(site))
    expect(isCompleted(run(sim, 60))).toBe(true)
  })

  it.each(['shout', '67', 'throw', 'sprint'] as const)('goes back a name after a %s, but not for noise outside', (noise) => {
    const { sim, site } = opened(2)
    run(sim, 10)
    const { index } = getRoll(sim)
    const player = sim.players.get('p0')!
    const make = () => {
      carry(player, ['bottle'])
      if (noise === 'shout') sim.act('p0', { type: 'shout', call: 'help' })
      else if (noise === '67') sim.act('p0', { type: 'emote', emote: 'sixSeven' })
      else if (noise === 'throw') sim.act('p0', { type: 'throw', yaw: site.yaw, pitch: 0 })
      else player.stride = 0.5
    }
    const events = run(sim, 1, make)
    expect(acts(events).filter((act) => act === 'lost')).toHaveLength(1)
    expect(getRoll(sim).index).toBe(index - 1)
    put(sim, 'p0', START)
    run(sim, ROLL_CALL.restSeconds)
    expect(acts(run(sim, 1, make))).toEqual([])
    expect(getRoll(sim).index).toBe(index - 1)
  })

  it.each<[string, (sim: Simulation) => void]>([
    ['downed', (sim) => sim.capture(sim.players.get('p1')!)],
    ['disconnected', (sim) => sim.disconnect('p1')],
    ['gone', (sim) => sim.removePlayer('p1')],
    ['dragged away', (sim) => (sim.players.get('p1')!.taken = 'dragged')],
    ['in space', (sim) => put(sim, 'p1', SPACE_GATE)],
  ])('does not wait for a player who is %s', (_, lose) => {
    const { sim } = opened(3)
    put(sim, 'p1', START)
    run(sim, 2)
    expect(getRoll(sim).missing).toEqual(['p1'])
    lose(sim)
    expect(getRoll(sim).missing).toEqual([])
    expect(isCompleted(run(sim, 60))).toBe(true)
  })

  it('waits for a player who comes back', () => {
    const { sim, site } = opened(2)
    sim.disconnect('p1')
    put(sim, 'p1', START)
    run(sim, 5)
    sim.reconnect('p1')
    expect(getRoll(sim).missing).toEqual(['p1'])
    put(sim, 'p1', standAt(site))
    expect(isCompleted(run(sim, 60))).toBe(true)
  })

  it('counts a player hiding in the room', () => {
    const { sim, site } = opened(1)
    const locker = lockers.find((entry) => inRoom(entry, site))!
    put(sim, 'p0', { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.8, z: locker.z + Math.cos(locker.yaw) * 0.8 })
    sim.act('p0', { type: 'locker', id: locker.id })
    expect(sim.players.get('p0')!.status).toBe('hidden')
    expect(isCompleted(run(sim, 60))).toBe(true)
  })

  it.each([1, 2, 3, 4])('draws Pantemannen from 13 metres away, with time to reach a locker before he reaches the register, seed %i', (seed) => {
    const { sim, site } = opened(1, seed)
    const { body } = sim.players.get('p0')!
    const isReachable = createRegion(body)
    const spot = Array.from({ length: 48 }, (_, step) => ({ floor: site.floor, x: site.x + Math.sin((step * Math.PI) / 24) * 13, z: site.z + Math.cos((step * Math.PI) / 24) * 13 }))
      .find((place) => isReachable(place) && !inRoom(place, site) && !sim.world.clear(place.floor, place, body, 1.6))!
    const wayToHide = Math.min(...lockers.filter((locker) => inRoom(locker, site)).map((locker) => distance(locker, body)))
    let heardAt = 0
    let reachedAt = 0
    run(sim, SECONDS.alone, () => {
      if (!heardAt && sim.monster.state === 'investigate') heardAt = sim.time
      if (!heardAt) sim.monster.place(spot, false)
      if (!reachedAt && distance(sim.monster.body, body) < 2) reachedAt = sim.time
    })
    expect(heardAt).toBeGreaterThan(0)
    expect((reachedAt || sim.time) - heardAt).toBeGreaterThan(REACTION_SECONDS + wayToHide / SPEED.sprint)
  })
})

describe('what a player is told', () => {
  const listPlaces = (sim: Simulation, id: string) => {
    const snapshot = sim.snapshot(id)
    return listGoals(snapshot, snapshot.players.find((player) => player.id === id)!, []).filter(({ kind }) => kind === 'objective').flatMap(({ places }) => places)
  }

  it('leads everybody to the register, and afterwards only those outside', () => {
    const { sim } = createTeam(3, 1, 4)
    sim.objectives.launch('rollcall')
    for (const id of ['p0', 'p1', 'p2']) expect(listPlaces(sim, id)).toHaveLength(1)
    const open = opened(3).sim
    put(open, 'p2', START)
    expect(['p0', 'p1', 'p2'].map((id) => listPlaces(open, id).length)).toEqual([0, 0, 1])
  })

  it('sends everybody to the register before the first name', () => {
    const { sim } = createTeam(3, 1, 4)
    sim.objectives.launch('rollcall')
    const read = (id: string) => {
      const [place] = listPlaces(sim, id)
      return describeTask(sim.snapshot(id), id, { kind: 'objective', place, room: '', distance: 1, ahead: place, path: [place] })
    }
    for (const id of ['p0', 'p1', 'p2']) expect(read(id)).toMatchObject({ icon: 'register', text: strings.steps.register.together, places: [] })
  })

  it('says whose name is called, who is missing, and that one name is too many', () => {
    const { sim } = opened(3)
    const read = (id: string) => describeTask(sim.snapshot(id), id, null)!
    const tell = (id: string) => read(id).text
    expect(tell('p0')).toContain('P0')
    expect(read('p0').places).toHaveLength(ROLL_CALL.names.together - 1)
    put(sim, 'p2', START)
    expect(tell('p0')).toContain('P2')
    expect(tell('p2')).toBe(strings.roll.outside)
    put(sim, 'p2', sim.players.get('p0')!.body)
    run(sim, (ROLL_CALL.names.together - 1) * ROLL_CALL.nameSeconds + 0.5)
    expect(strings.roll.strangers.some((name) => tell('p0').includes(name))).toBe(true)
    expect(read('p0').places).toHaveLength(ROLL_CALL.names.together)
  })
})

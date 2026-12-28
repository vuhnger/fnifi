import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { DESCENT, MAX_PLAYERS, SPEED, WOUND_SECONDS, countCards, listWakes } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import type { Action } from '../../shared/game/state.ts'
import { START, roomAt } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { findPath, isOpenOn } from '../../shared/map/nav.ts'
import { type Fixture, findCenter } from '../../shared/map/replica.ts'
import { CONSOLE_SEAT, REPLICA_FLOOR, TELETYPE_FRONT, isInReplica } from '../../shared/map/terminals.ts'
import { type Wake, Process } from '../../shared/monster/process.ts'
import { Walker } from '../../src/game/player/walker.ts'
import { FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { FRAME, Visitor, crew, enter, operate, findRun, stand, walkTowards } from '../support/visitor.ts'

const teams = Array.from({ length: MAX_PLAYERS }, (_, index) => index + 1)
const isInside = (player: Player) => isInReplica(player.body)
const findLayout = (sim: Simulation) => sim.world.replica!.layout
const roomNumber = (sim: Simulation, room: number) => findLayout(sim).rooms[room].number
const drainActs = (sim: Simulation) => sim.drain().flatMap((event) => (event.type === 'descent' ? [event.act] : []))

function tick(sim: Simulation, seconds: number, each: () => void = () => {}) {
  for (let time = 0; time < seconds; time += FRAME) {
    each()
    sim.update(FRAME)
  }
}

const standAt = (player: Player, { x, z }: Fixture) => {
  player.body = { floor: REPLICA_FLOOR, x, z }
}

function release(sim: Simulation, wake: Wake, prey: readonly Player[], cellsAway = 6) {
  const { layout } = sim.world.replica!
  const steps = sim.world.replica!.countSteps(prey[0].body)
  const process = new Process(0, wake, prey.map(({ id }) => id), findCenter(layout, steps.indexOf(cellsAway)))
  const run = sim.descent['run']!
  run.processes = [process]
  run.age = DESCENT.calmSeconds
  return process
}

function pace(sim: Simulation, player: Player, speed: number = SPEED.walk) {
  const { layout } = sim.world.replica!
  const home = { ...player.body }
  const corridor = findCenter(layout, layout.cells.indexOf(0))
  let goal: { x: number; z: number } = corridor
  return () => {
    if (distance(player.body, goal) < 0.5) goal = goal === corridor ? home : corridor
    walkTowards(sim, player, goal, speed)
  }
}

function finishLevel(sim: Simulation, limit = 400) {
  const { level } = findRun(sim)
  const visitors = [...sim.players.values()].filter(isInside).map((player) => new Visitor(sim, player))
  const isThere = () => sim.descent.view().run?.level === level
  for (let time = 0; time < limit && isThere(); time += FRAME) {
    for (const visitor of visitors) if (isInside(visitor.player) && isThere()) visitor.act()
    sim.update(FRAME)
  }
}

function clearLevel(sim: Simulation, player: Player) {
  sim.descent['run']!.isFed = true
  standAt(player, findLayout(sim).stairs)
  sim.act(player.id, { type: 'descend' })
}

describe('the terminals', () => {
  it('stand in Terminalstua where people can reach them once the tower opens', () => {
    for (const at of [TELETYPE_FRONT, CONSOLE_SEAT.stand]) {
      expect(roomAt(at.floor, at.x, at.z)?.name).toBe('Terminalstua')
      expect(isWalkable(at)).toBe(true)
      expect(findPath(START, at, {})).not.toBeNull()
      expect([1, 2].map((night) => isOpenOn(night, at))).toEqual([false, true])
    }
  })

  it.each(teams)('take %i players in and home again while the night goes on', (count) => {
    const { sim, players } = crew(count)
    enter(sim, ...players)
    expect(players.every(isInside)).toBe(true)
    sim.update(1)
    expect(sim.phase).toBe('playing')
    expect(sim.standing()).toEqual([])
    for (const player of players) {
      standAt(player, findLayout(sim).terminal)
      sim.act(player.id, { type: 'teletype' })
    }
    expect(players.map(({ body }) => body)).toEqual(players.map(() => TELETYPE_FRONT))
    sim.update(0.1)
    expect(sim.descent.view()).toMatchObject({ run: null, isOpen: false })
    sim.update(1)
    tick(sim, DESCENT.restSeconds)
    expect(sim.descent.view().isOpen).toBe(true)
  })

  it('ignore anyone who is not standing at them', () => {
    const { sim, player } = crew(1)
    for (const body of [START, { ...TELETYPE_FRONT, floor: 3 }, { ...TELETYPE_FRONT, x: -16.8 }]) {
      for (const type of ['teletype', 'console', 'descend'] as const) {
        player.body = { ...body }
        sim.act(player.id, { type })
        expect(player).toMatchObject({ body, seat: null })
      }
    }
  })

  it('seat only one player at the console, and let go when that player stands up, is taken or drops out', () => {
    const { sim, players: [first, second] } = crew(2)
    const isManned = () => sim.descent.view().operator !== null
    operate(sim, first)
    operate(sim, second)
    expect([first.seat !== null, second.seat]).toEqual([true, null])
    sim.act(first.id, { type: 'rise' })
    expect(isManned()).toBe(false)
    operate(sim, second)
    expect(isManned()).toBe(true)
    sim.disconnect(second.id)
    expect(isManned()).toBe(false)
    operate(sim, first)
    sim.capture(first)
    expect(isManned()).toBe(false)
    expect(first.status).toBe('downed')
  })
})

describe('what lives there', () => {
  function inside(count = 2) {
    const all = crew(count)
    enter(all.sim, ...all.players)
    all.sim.update(FRAME)
    return all
  }

  it('waits while anyone it follows is walking, and comes when they all stand still', () => {
    const { sim, players: [walking, standing] } = inside()
    const process = release(sim, 'still', [walking, standing])
    const from = { ...process.at }
    tick(sim, 6, pace(sim, walking))
    expect(process.at).toEqual(from)
    tick(sim, 1.5, () => sim.applyInput(walking.id, stand(walking)))
    expect(distance(process.at, from)).toBeGreaterThan(1)
    const halted = { ...process.at }
    const walkOn = pace(sim, standing)
    tick(sim, 0.5, walkOn)
    const settled = { ...process.at }
    tick(sim, 3, walkOn)
    expect(process.at).toEqual(settled)
    expect(distance(halted, settled)).toBeLessThan(1.5)
  })

  it('follows others once its own players are gone', () => {
    const { sim, players: [gone, left] } = inside()
    const process = release(sim, 'still', [gone])
    sim.disconnect(gone.id)
    const from = { ...process.at }
    tick(sim, 1.5)
    expect(distance(process.at, from)).toBeGreaterThan(1)
    expect(isInside(left)).toBe(true)
  })

  it('has another kind that only runs when someone runs', () => {
    const { sim, player } = inside(1)
    const process = release(sim, 'sprint', [player])
    const from = { ...process.at }
    tick(sim, 3)
    tick(sim, 3, pace(sim, player))
    expect(process.at).toEqual(from)
    tick(sim, 2, pace(sim, player, SPEED.sprint))
    expect(process.at).not.toEqual(from)
  })

  it('has a third kind that keeps its own time', () => {
    const { sim, player } = inside(1)
    const process = release(sim, 'clock', [player], 9)
    const from = { ...process.at }
    const walkOn = pace(sim, player)
    tick(sim, DESCENT.clock.restSeconds - 1, walkOn)
    expect(process.at).toEqual(from)
    tick(sim, 2.5, walkOn)
    expect(process.at).not.toEqual(from)
  })

  it('throws whoever it catches out of the simulation, hurt but alive, and lets nobody back in to that run', () => {
    const { sim, players: [caught, other] } = inside()
    release(sim, 'still', [caught], 2)
    tick(sim, 4)
    expect(caught.status).toBe('active')
    expect(caught.body).toEqual(TELETYPE_FRONT)
    expect(caught.wounded).toBeGreaterThan(WOUND_SECONDS - 5)
    expect(isInside(other)).toBe(true)
    enter(sim, caught)
    expect(isInside(caught)).toBe(false)
    operate(sim, caught)
    expect(sim.descent.view(caught.id).run?.plan).not.toBeNull()
  })

  it('never stands closer than it should when a run begins', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { sim, player } = crew(1, { seed })
      enter(sim, player)
      tick(sim, DESCENT.calmSeconds + 0.2, () => sim.applyInput(player.id, stand(player)))
      for (const process of findRun(sim).processes) expect(sim.world.replica!.measureLength(process, player.body), `seed ${seed}`).toBeGreaterThan(14)
    }
  })

  it('comes in more kinds and numbers the deeper and the more people, up to a limit', () => {
    expect(listWakes(1, 1)).toEqual(['still'])
    expect(listWakes(3, 1)).toEqual(['still', 'sprint'])
    expect(listWakes(5, 7)).toEqual(['still', 'still', 'still', 'still', 'sprint', 'clock'])
    for (const count of teams) expect(listWakes(40, count).length).toBeLessThanOrEqual(6)
  })
})

describe('a level', () => {
  it.each(teams)('can be finished by %i players', (count) => {
    const { sim, players } = crew(count, { seed: 20 + count })
    enter(sim, ...players)
    finishLevel(sim, 260)
    expect(drainActs(sim)).toContain('descended')
  })

  it.each([1, 2, 3])('can be finished alone on level %i', (level) => {
    const { sim, player } = crew(1, { seed: 60 + level })
    enter(sim, player)
    for (let above = 1; above < level; above++) clearLevel(sim, player)
    finishLevel(sim, 300)
    expect(sim.descent.view().level).toBeGreaterThan(level)
  })

  it('keeps what was done on a punch when the player lets go', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    standAt(player, findLayout(sim).punches[0])
    sim.act(player.id, { type: 'hold', kind: 'card', punch: 0 })
    tick(sim, 1)
    const reached = findRun(sim).punches[0]
    expect(reached).toBeGreaterThan(0.2)
    sim.act(player.id, { type: 'release' })
    tick(sim, 1)
    expect(findRun(sim).punches[0]).toBe(reached)
    sim.act(player.id, { type: 'hold', kind: 'card', punch: 0 })
    expect(player.hold?.progress).toBe(reached)
  })

  it('gives a card only for the punches the plan shows', () => {
    const { sim, players: [inside, watching] } = crew(2)
    operate(sim, watching)
    enter(sim, inside)
    const { live } = sim.descent.view(watching.id).run!.plan!
    expect(live).toHaveLength(countCards(1, 2))
    expect(sim.descent.view(inside.id).run!.plan).toBeNull()
    findLayout(sim).punches.forEach((punch, index) => {
      standAt(inside, punch)
      sim.descent.complete(inside, { kind: 'card', progress: 1, subject: String(index) })
      expect(drainActs(sim).at(-1)).toBe(live.includes(index) ? 'card' : 'blank')
    })
    expect(findRun(sim).cards).toBe(countCards(1, 2))
  })

  it('takes everybody down together and gets deeper every time', () => {
    const { sim, players } = crew(3)
    enter(sim, ...players)
    for (let level = 2; level < 12; level++) {
      clearLevel(sim, players[level % 3])
      expect(findRun(sim)).toMatchObject({ level, cards: 0, isFed: false })
      expect(players.every(isInside)).toBe(true)
      sim.update(0.1)
    }
  })

  it('pays with bottles and light, but only once for each level and never more than its share', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    player.battery = 0.1
    for (let level = 1; level < 7; level++) clearLevel(sim, player)
    expect(sim.deposited).toBe(DESCENT.bottles)
    expect(player.battery).toBe(1)
  })

  it('starts again one level up after everybody was caught, and where it was after leaving', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    clearLevel(sim, player)
    clearLevel(sim, player)
    standAt(player, findLayout(sim).terminal)
    sim.act(player.id, { type: 'teletype' })
    tick(sim, DESCENT.restSeconds + 1)
    enter(sim, player)
    expect(findRun(sim).level).toBe(3)
    release(sim, 'still', [player], 2)
    tick(sim, 4)
    expect(isInside(player)).toBe(false)
    tick(sim, DESCENT.restSeconds + 1)
    enter(sim, player)
    expect(findRun(sim).level).toBe(2)
  })
})

describe('the console', () => {
  function manned() {
    const all = crew(2)
    const [inside, watching] = all.players
    operate(all.sim, watching)
    enter(all.sim, inside)
    all.sim.descent['run']!.age = -100
    all.sim.drain()
    return { ...all, inside, watching }
  }

  it('shuts one room at a time, and the doors open again by themselves', () => {
    const { sim, watching } = manned()
    const order = (room: number) => sim.act(watching.id, { type: 'command', room: roomNumber(sim, room), order: 'doors' })
    order(1)
    order(2)
    expect(findRun(sim).shut).toEqual([1])
    tick(sim, DESCENT.shutSeconds + 0.2)
    expect(findRun(sim).shut).toEqual([])
    order(2)
    expect(findRun(sim).shut).toEqual([])
    tick(sim, DESCENT.shutRestSeconds)
    order(2)
    expect(findRun(sim).shut).toEqual([2])
  })

  it('keeps the plan from the dead, who only see what those inside see', () => {
    const { sim, players: [inside, watching, lost, busy] } = crew(4)
    operate(sim, watching)
    enter(sim, inside)
    lost.status = 'dead'
    expect(sim.snapshot(lost.id).descent.run).toMatchObject({ level: 1, plan: null })
    expect(sim.snapshot(busy.id).descent.run).toBeNull()
  })

  it('lights one room for a while', () => {
    const { sim, watching } = manned()
    sim.act(watching.id, { type: 'command', room: roomNumber(sim, 3), order: 'lamp' })
    expect(findRun(sim).lit).toEqual([3])
    tick(sim, DESCENT.lampSeconds + 0.2)
    expect(findRun(sim).lit).toEqual([])
  })

  it('reaches every room that shares the number', () => {
    const { sim, watching, inside } = manned()
    while (findRun(sim).level < 6) clearLevel(sim, inside)
    const { rooms } = findLayout(sim)
    const twins = rooms.filter(({ number }) => rooms.filter((room) => room.number === number).length > 1 && number !== '')
    expect(twins.length).toBeGreaterThan(1)
    const shared = rooms.filter(({ number }) => number === twins[0].number).map(({ id }) => id)
    sim.act(watching.id, { type: 'command', room: twins[0].number, order: 'lamp' })
    sim.act(watching.id, { type: 'command', room: twins[0].number, order: 'doors' })
    expect(findRun(sim)).toMatchObject({ lit: shared, shut: shared })
  })

  it('obeys nobody else and no room that does not exist', () => {
    const { sim, inside, watching } = manned()
    for (const order of ['doors', 'lamp'] as const) {
      sim.act(inside.id, { type: 'command', room: roomNumber(sim, 1), order })
      for (const room of ['', '0000']) sim.act(watching.id, { type: 'command', room, order })
      sim.act(watching.id, { type: 'rise' })
      sim.act(watching.id, { type: 'command', room: roomNumber(sim, 1), order })
      operate(sim, watching)
    }
    expect(findRun(sim)).toMatchObject({ shut: [], lit: [] })
    expect(drainActs(sim)).toEqual([])
  })

  it('shows the simulation to nobody who is neither in it nor at the console', () => {
    const { sim, watching } = manned()
    sim.act(watching.id, { type: 'rise' })
    expect(sim.snapshot(watching.id).descent).toMatchObject({ level: 1, operator: null, run: null })
  })
})

describe('the rest of the night', () => {
  it('mentions the terminal once, and only to people who can reach it and have not found it', () => {
    const hear = (night: number, isFound: boolean) => {
      const { sim, players: [player] } = crew(1)
      sim.startNight(night)
      sim.monster.arrive = () => undefined
      if (isFound) enter(sim, player)
      sim.drain()
      let heard = 0
      tick(sim, DESCENT.announceSeconds * 2, () => {
        player.status = 'active'
        heard += drainActs(sim).filter((act) => act === 'found').length
      })
      return heard
    }
    expect([hear(DESCENT.fromNight - 1, false), hear(DESCENT.fromNight, false), hear(DESCENT.fromNight, true), hear(SURGEON_NIGHT, false)]).toEqual([0, 1, 0, 0])
  })

  it('never hears or hunts anyone inside', () => {
    const { sim, player } = crew(1)
    sim.layBottles()
    sim.monster.arrive()
    enter(sim, player)
    const walkOn = pace(sim, player, SPEED.sprint)
    release(sim, 'clock', [player], 9)
    sim.descent['run']!.processes = [new Process(0, 'clock', [], { x: 0, z: 0 })]
    tick(sim, 40, () => {
      walkOn()
      sim.act(player.id, { type: 'shout', call: 'help' })
      expect(sim.monster.target).toBeNull()
    })
    expect(sim.phase).toBe('playing')
  })

  it.each([FIGHT_NIGHT, SURGEON_NIGHT])('brings everybody back when the last part of night %i begins', (night) => {
    const { sim, players } = crew(3, { night: FIGHT_NIGHT })
    enter(sim, ...players)
    const other = crew(1, { night })
    sim.finale = other.sim.finale ?? ({ update() {}, view: () => null, opensExit: false } as never)
    sim.update(0.1)
    expect(players.some(isInside)).toBe(false)
    enter(sim, players[0])
    expect(isInside(players[0])).toBe(false)
  })

  it('stays shut on a night that is only a fight', () => {
    const { sim, player } = crew(1, { night: SURGEON_NIGHT })
    enter(sim, player)
    expect(isInside(player)).toBe(false)
    expect(sim.descent.view().isOpen).toBe(false)
  })

  it('starts every night outside, and every game from the top', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    clearLevel(sim, player)
    sim.startNight(3)
    expect(isInside(player)).toBe(false)
    expect(sim.world.replica).toBeNull()
    expect(sim.descent.view().level).toBe(2)
    enter(sim, player)
    sim.toLobby()
    expect(sim.descent.view()).toMatchObject({ level: 1, run: null })
  })
})

describe('the connection', () => {
  it('keeps a place for a player who drops out, on whatever level the others have reached', () => {
    const { sim, players: [away, other] } = crew(2)
    enter(sim, away, other)
    sim.disconnect(away.id)
    clearLevel(sim, other)
    sim.reconnect(away.id)
    sim.update(0.1)
    expect(isInside(away)).toBe(true)
    expect(sim.applyInput(away.id, stand(away))).toBeNull()
    expect(sim.descent.view(away.id).run?.level).toBe(2)
  })

  it('waits for the only player inside when the connection drops, and gives a moment to get going', () => {
    const { sim, players: [away, other] } = crew(2)
    enter(sim, away)
    operate(sim, other)
    const { seed } = findRun(sim)
    const at = { ...away.body }
    for (let i = 0; i < 10 / FRAME; i++) sim.update(FRAME)
    if (!isInside(away)) throw new Error('was caught before the connection dropped')
    sim.disconnect(away.id)
    const before = findRun(sim).processes
    for (let i = 0; i < 60 / FRAME; i++) sim.update(FRAME)
    expect(findRun(sim).processes.map(({ x, z }) => ({ x, z }))).toEqual(before.map(({ x, z }) => ({ x, z })))
    sim.reconnect(away.id)
    for (let i = 0; i < (DESCENT.calmSeconds - 0.5) / FRAME; i++) sim.update(FRAME)
    expect(findRun(sim)).toMatchObject({ seed })
    expect(away.body).toEqual(at)
    expect(findRun(sim).processes.map(({ x, z }) => ({ x, z }))).toEqual(before.map(({ x, z }) => ({ x, z })))
  })

  it('ends the run when the only player inside is gone for good', () => {
    const { sim, players: [gone] } = crew(2)
    enter(sim, gone)
    sim.disconnect(gone.id)
    sim.update(0.1)
    sim.removePlayer(gone.id)
    sim.update(0.1)
    expect(sim.descent.view().run).toBeNull()
  })

  it('brings a player home who comes back after the run is over', () => {
    const { sim, players: [away, other] } = crew(2)
    enter(sim, away, other)
    sim.disconnect(away.id)
    standAt(other, findLayout(sim).terminal)
    sim.act(other.id, { type: 'teletype' })
    sim.update(0.1)
    sim.reconnect(away.id)
    expect(away.body).toEqual(TELETYPE_FRONT)
  })

  it('leaves what a leaving player carried in the building', () => {
    const { sim, players: [gone] } = crew(2)
    gone.bag = ['drink', 'battery']
    enter(sim, gone)
    sim.removePlayer(gone.id)
    expect(sim.supplies.items.filter(({ kind }) => kind === 'drink').some(({ floor, x }) => floor === TELETYPE_FRONT.floor && x < -16)).toBe(true)
  })

  it('moves the browser of the player along, both in and out', () => {
    const { sim, player } = crew(1)
    const walker = new Walker({ ...TELETYPE_FRONT })
    enter(sim, player)
    walker.correct(sim.applyInput(player.id, { ...stand(player), ...walker.body })!, sim.world)
    expect(walker.body).toEqual(player.body)
    standAt(player, findLayout(sim).terminal)
    walker.place(player.body)
    sim.act(player.id, { type: 'teletype' })
    walker.correct(sim.applyInput(player.id, { ...stand(player), ...walker.body })!, sim.world)
    expect(walker.body).toEqual(TELETYPE_FRONT)
  })
})

describe('hostile messages', () => {
  const act = (action: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action }))

  it('are refused when they are malformed', () => {
    const wrong = [
      { type: 'teletype', level: 9 },
      { type: 'descend', floor: 101 },
      { type: 'command', room: '1211' },
      { type: 'command', room: '-121', order: 'doors' },
      { type: 'command', room: 1211, order: 'lamp' },
      { type: 'command', room: '12111', order: 'lamp' },
      { type: 'command', room: '1211', order: 'explode' },
      { type: 'hold', kind: 'card' },
      { type: 'hold', kind: 'card', punch: -1 },
      { type: 'hold', kind: 'card', punch: 1e12 },
      { type: 'hold', kind: 'deck', punch: 1 },
    ]
    for (const action of wrong) expect(act(action), JSON.stringify(action)).toBeNull()
    for (const action of [{ type: 'teletype' }, { type: 'console' }, { type: 'descend' }, { type: 'command', room: '1211', order: 'doors' }, { type: 'hold', kind: 'card', punch: 0 }, { type: 'hold', kind: 'deck' }]) expect(act(action)).not.toBeNull()
  })

  it('do nothing from the wrong floor, from out of reach, through a wall or too early', () => {
    const { sim, players: [inside, outside] } = crew(2)
    enter(sim, inside)
    const { punches, reader, stairs, terminal, arrival } = findLayout(sim)
    const { x, z } = punches[0]
    const attempts: Action[] = [{ type: 'hold', kind: 'card', punch: 0 }, { type: 'hold', kind: 'card', punch: 99 }, { type: 'hold', kind: 'deck' }, { type: 'descend' }]
    const corridor = findCenter(findLayout(sim), findLayout(sim).cells.indexOf(0))
    for (const body of [{ floor: 2, x, z }, { floor: REPLICA_FLOOR, ...corridor }]) {
      for (const player of [inside, outside]) {
        for (const action of [...attempts, { type: 'command', room: roomNumber(sim, 1), order: 'doors' } as const]) {
          player.body = { ...body }
          sim.act(player.id, action)
          expect(player.hold).toBeNull()
          expect(player.body).toEqual(body)
        }
      }
    }
    for (const fixture of [reader, stairs]) {
      standAt(inside, fixture)
      for (const action of attempts) sim.act(inside.id, action)
      expect(inside.hold).toBeNull()
    }
    expect(findRun(sim)).toMatchObject({ level: 1, isFed: false })
    inside.body = { floor: REPLICA_FLOOR, ...arrival }
    expect(sim.applyInput(inside.id, { ...stand(inside), x: arrival.x + 12 })).not.toBeNull()
    expect(sim.applyInput(inside.id, { ...stand(inside), floor: 0 })).not.toBeNull()
    expect(distance(inside.body, terminal)).toBeLessThan(CELL_REACH)
  })
})

const CELL_REACH = 2.5

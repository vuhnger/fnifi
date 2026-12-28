import { describe, expect, it } from 'vitest'
import { START, doors, rooms } from '../../shared/map/building.ts'
import { distance } from '../../shared/common/math.ts'
import { isOpenOn, createRegion } from '../../shared/map/nav.ts'
import { hasDanger } from '../../shared/game/nights.ts'
import { type ItemKind, SPEED, GUARD_ROBOT, isBottle } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { mountsIn, standAt } from '../../shared/objectives/sites.ts'
import { carry, tick, unlockEntrance } from '../support/bot.ts'
import { findFirstNight, FIGHT_NIGHT, nights } from '../support/nights.ts'
import { createTeam } from '../support/team.ts'

const hall = { floor: 0, x: 92, z: 8 }
const NIGHT = findFirstNight('guardRobot')
const GAMES = [1, 2, 3, 4, 5, 6]
const SHARE = 3
type Act = Extract<GameEvent, { type: 'guardRobot' }>['act']

const listActs = (events: GameEvent[]): Act[] => events.flatMap((event) => (event.type === 'guardRobot' ? [event.act] : []))
const countBottles = (sim: Simulation) => [...sim.supplies.items.map(({ kind }) => kind), ...[...sim.players.values()].flatMap(({ bag }) => bag)].filter(isBottle).length

function meeting({ size = 2, night = NIGHT, distance: away = 8, bag = [] as ItemKind[] } = {}) {
  const { sim } = createTeam(size, 1, night)
  sim.monster.arrive = () => undefined
  sim.supplies.items = []
  for (const other of sim.standing().slice(1)) Object.assign(other, { light: false, body: { ...START, floor: 1, x: 53, z: 16 } })
  const [player] = sim.standing()
  Object.assign(player, { body: { ...hall, x: hall.x + away }, light: true })
  carry(player, bag, 1)
  Object.assign(sim.guardRobot, { body: { ...hall }, yaw: Math.PI / 2, state: 'round', shift: 300, timer: 60 })
  sim.drain()
  return { sim, player, guardRobot: sim.guardRobot }
}

describe('the guard robot', () => {
  it('walks from the third night on, and never on a night without bottles', { timeout: 60_000 }, () => {
    for (const night of nights) {
      const { sim } = createTeam(2, 5, night)
      sim.monster.arrive = () => undefined
      for (const player of sim.standing()) player.light = false
      let isSeen = false
      Object.assign(sim.guardRobot, { timer: 1 })
      tick(sim, 10, () => (isSeen ||= sim.guardRobot.view() !== null))
      expect(isSeen, `night ${night}`).toBe(hasDanger(night, 'guardRobot'))
    }
  })

  it('comes for a lit flashlight, but not for a dark player or a noise', () => {
    const lit = meeting()
    tick(lit.sim, 1.5)
    expect(listActs(lit.sim.drain())).toEqual(['spotted'])
    expect(lit.guardRobot.view()).toMatchObject({ state: 'approach', target: lit.player.id })
    const dark = meeting()
    dark.player.light = false
    tick(dark.sim, 5, () => dark.sim.noise(dark.player.body, 30))
    expect(listActs(dark.sim.drain())).toEqual([])
    expect(dark.guardRobot.state).toBe('round')
  })

  it('loses a player who switches the light off', () => {
    const { sim, player, guardRobot } = meeting({ bag: ['bottle'] })
    tick(sim, 1)
    player.light = false
    tick(sim, GUARD_ROBOT.loseSeconds + 0.3)
    expect(guardRobot.state).toBe('search')
    tick(sim, GUARD_ROBOT.searchSeconds + 0.3)
    expect(guardRobot.state).toBe('round')
    expect(player.bag).toEqual(['bottle'])
  })

  it('almost keeps up with a sprint, and catches everybody who walks, also when the player is alone', () => {
    expect(GUARD_ROBOT.approach).toBeLessThan(SPEED.sprint)
    expect(GUARD_ROBOT.approach).toBeGreaterThan(SPEED.sprint * 0.9)
    expect(GUARD_ROBOT.approach * GUARD_ROBOT.alone.pace).toBeGreaterThan(SPEED.walk)
  })

  it('takes only ordinary bottles, puts every one back far away and then leaves that player alone', () => {
    const { sim, player, guardRobot } = meeting({ distance: 3, bag: ['bottle', 'last', 'can', 'socks', 'drink', 'large', 'laptop'] })
    tick(sim, 3)
    expect(player.bag).toEqual(['last', 'socks', 'drink', 'laptop'])
    expect(sim.supplies.items.map(({ kind }) => kind).sort()).toEqual(['bottle', 'can', 'large'])
    expect(player.deliveries).toEqual([])
    expect(sim.supplies.items.map(({ machine }) => machine)).toEqual([1, 1, 1])
    for (const item of sim.supplies.items) expect(item.floor !== player.body.floor || distance(item, player.body) > GUARD_ROBOT.scatterDistance).toBe(true)
    expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'guardRobot', act: 'taken', player: player.id, count: 3 }))
    carry(player, ['bottle'])
    tick(sim, GUARD_ROBOT.spareSeconds - 10)
    expect(listActs(sim.drain())).not.toContain('taken')
    Object.assign(guardRobot, { body: { ...player.body, x: player.body.x - 3 }, state: 'round', timer: 60, shift: 300 })
    tick(sim, 14)
    expect(listActs(sim.drain())).toContain('taken')
  })

  it('shows which bottles it takes from whom, reads them and rolls on', () => {
    const { sim, player, guardRobot } = meeting({ distance: 3, bag: ['bottle', 'socks', 'can'] })
    for (let time = 0; time < 5 && player.bag.length === 3; time += 0.05) tick(sim, 0.05)
    expect(guardRobot.view()).toMatchObject({ state: 'seize', target: player.id, loot: ['bottle', 'can'] })
    tick(sim, GUARD_ROBOT.seizeSeconds + 0.1)
    expect(guardRobot.view()).toMatchObject({ state: 'receipt', loot: ['bottle', 'can'] })
    tick(sim, GUARD_ROBOT.receiptSeconds + 0.1)
    expect(guardRobot.view()).toMatchObject({ state: 'round', loot: [] })
  })

  it('never harms anyone or stops the return of bottles for good', () => {
    const { sim, player } = meeting({ distance: 3, bag: ['bottle'] })
    player.hold = { kind: 'machine', progress: 0.5, subject: null }
    tick(sim, 3)
    expect(player).toMatchObject({ status: 'active', hold: null, held: false })
  })

  it('keeps out of the last fight, where the flashlights are needed', () => {
    const { sim, player, guardRobot } = meeting({ night: FIGHT_NIGHT, distance: 6, bag: ['bottle'] })
    unlockEntrance(sim)
    expect(sim.finale).not.toBeNull()
    tick(sim, 3)
    expect(guardRobot.state).not.toBe('approach')
    expect(player.bag).toEqual(['bottle'])
    player.body = { ...START, floor: 1, x: 53, z: 16 }
    tick(sim, 1)
    expect(guardRobot.view()).toBeNull()
  })
})

describe('the doors it locks', () => {
  const places = (night: number) => rooms.flatMap((room) => mountsIn(room).map(standAt)).filter((place) => isOpenOn(night, place))

  it.each(GAMES)('never cut anyone off, game %i', { timeout: 60_000 }, (seed) => {
    const night = NIGHT + (seed % 3)
    const { sim } = createTeam(2, seed * 7919, night)
    const everywhere = places(night)
    const reached = () => {
      const { doorLocked, shutters } = sim.world
      const isReached = createRegion(START, { doorPenalty: (door) => (doorLocked[door] ? Infinity : 0), shutters })
      return everywhere.map(isReached)
    }
    const before = [...sim.world.doorLocked]
    const open = reached()
    const { bolt } = sim.guardRobot
    for (const player of sim.standing()) player.body = { ...START }
    let locked = 0
    for (const { id } of doors.filter((door) => door.id % SHARE === seed % SHARE)) {
      bolt.reset()
      if (!bolt.fits(id)) continue
      bolt.lock(id)
      locked++
      expect(sim.world.doorLocked[id]).toBe(true)
      expect(reached(), `door ${id}`).toEqual(open)
      bolt.release()
      expect(sim.world.doorLocked).toEqual(before)
    }
    expect(locked).toBeGreaterThan(1)
  })

  it('give way to an objective that locks doors of its own, and come back as they were', () => {
    const { sim } = createTeam(2, 3, NIGHT)
    const { bolt } = sim.guardRobot
    const [mine, other] = doors.filter(({ id }) => bolt.fits(id)).map(({ id }) => id)
    bolt.lock(mine!)
    sim.lockDoors([other!, mine!], true)
    expect(bolt.door).toBeNull()
    expect([mine!, other!].map((id) => sim.world.doorLocked[id])).toEqual([true, true])
    tick(sim, GUARD_ROBOT.lockedSeconds[1] + 1)
    expect(sim.world.doorLocked[mine!]).toBe(true)
    sim.lockDoors([mine!, other!], false)
    expect(sim.world.doorLocked).toEqual(sim.locks)
    bolt.reset()
    bolt.lock(mine!)
    sim.setShutters([{ floor: 0, x1: 60, z1: 0, x2: 60, z2: 4 }])
    expect(sim.world.doorLocked[mine!]).toBe(false)
    bolt.reset()
    bolt.lock(mine!)
    tick(sim, GUARD_ROBOT.lockedSeconds[1] + 1)
    expect(sim.world.doorLocked).toEqual(sim.locks)
  })
})

describe('a whole night with the guard robot', () => {
  it('takes bottles from a team and loses none of them', { timeout: 120_000 }, () => {
    const acts = new Set<Act>()
    for (let seed = 1; seed <= 4 && !acts.has('taken'); seed++) {
      const { sim, team } = createTeam(3, seed, NIGHT)
      sim.monster.arrive = () => undefined
      sim.quota = 60
      const smallest = countBottles(sim)
      const hasVanished = () => countBottles(sim) + sim.deposited < smallest
      team.play(300, () => hasVanished() || listActs(team.events).includes('taken'))
      expect(hasVanished(), `game ${seed}`).toBe(false)
      for (const act of listActs(team.events)) acts.add(act)
    }
    expect([...acts]).toEqual(expect.arrayContaining(['arrived', 'spotted', 'taken']))
  })
})

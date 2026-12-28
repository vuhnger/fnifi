import { describe, expect, it } from 'vitest'
import { Room } from '../../server/rooms.ts'
import { START, descents, passages, rooms } from '../../shared/map/building.ts'
import { patch } from '../../shared/common/delta.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { findPath, createRegion } from '../../shared/map/nav.ts'
import { pickDestination, createPlan } from '../../shared/objectives/plays.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { createRng } from '../../shared/common/rng.ts'
import { OBJECTIVE_TRUCE_SECONDS, PLAYER_RADIUS } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { chooseLocks } from '../../shared/map/breaches.ts'
import { chooseCut } from '../../shared/objectives/shutters.ts'
import { canUse, mountsIn, listSiteRooms, standAt, walkBetween, measureWalk } from '../../shared/objectives/sites.ts'
import { type GameEvent, type PlannedKind, type SiteView, objectiveKinds } from '../../shared/game/state.ts'
import type { Body } from '../../shared/map/world.ts'
import { findGuide, listGoals } from '../../src/game/player/guide.ts'
import { findTarget } from '../../src/game/player/targets.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { describeStep, siteText } from '../../src/ui/hud/objectives.ts'
import { type Team, siteKinds, createTeam, teamSizes } from '../support/team.ts'
import { bottleNights, teamsOn } from '../support/nights.ts'

const nightOf: Record<PlannedKind, number> = { switches: 1, rounds: 2, code: 2, vault: 3, shutter: 4, call: 3, delivery: 3, rollcall: 4, lecture: 4, beers: 2, assignment: 4 }
const splitting: readonly PlannedKind[] = objectiveKinds.filter((kind) => !['rounds', 'rollcall', 'lecture', 'beers'].includes(kind))

type Outcome = Extract<GameEvent, { type: 'objective' }>['state']

const outcomes = (events: readonly GameEvent[]): Outcome[] => events.flatMap((event) => (event.type === 'objective' ? [event.state] : []))

function started(kind: PlannedKind, size: number, seed = 1) {
  const { sim, team } = createTeam(size, seed, nightOf[kind])
  sim.monster.arrive = () => undefined
  sim.follower.update = () => undefined
  sim.layBottles()
  expect(sim.objectives.launch(kind)).toBe(true)
  sim.objectives.plan = []
  return { sim, team }
}

const put = (sim: Simulation, id: string, body: Body) => {
  const player = sim.players.get(id)!
  player.body = { floor: body.floor, x: body.x, z: body.z }
  player.hold = null
}

const listSites = (sim: Simulation) => sim.snapshot().objective!.sites
const hold = (sim: Simulation, id: string, site: SiteView) => sim.act(id, { type: 'hold', kind: 'objective', site: site.id })

function run(sim: Simulation, seconds: number, each: () => void = () => {}) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds; time += 0.1) {
    each()
    sim.update(0.1)
    events.push(...sim.drain())
  }
  return events
}

function winsTheRest(sim: Simulation, team: Team) {
  expect(sim.objectives.current).toBeNull()
  expect(sim.world.shutters).toEqual([])
  expect(sim.world.doorLocked).toEqual(sim.locks)
  team.play(600)
  return sim.phase === 'won'
}

describe('the plan', () => {
  it('teaches one simple objective first and varies the rest by seed', () => {
    const plans = Array.from({ length: 40 }, (_, seed) => bottleNights.map((night) => createPlan(createRng(seed), night)))
    expect(plans.every(([first]) => first.join() === 'switches')).toBe(true)
    expect(new Set(plans.map((plan) => JSON.stringify(plan))).size).toBeGreaterThan(20)
    expect(new Set(plans.flat(2)).size).toBe(objectiveKinds.length)
    for (const plan of plans) for (const night of plan) expect(night.some((kind) => splitting.includes(kind))).toBe(true)
  })

  it('is the same for the same seed', () => {
    const [a, b] = [createTeam(3, 5, 4), createTeam(3, 5, 4)]
    a.team.play(120)
    b.team.play(120)
    expect(a.sim.snapshot()).toEqual(b.sim.snapshot())
  })

  it('leaves the team alone between objectives', () => {
    const { sim } = createTeam(3, 2, 4)
    sim.monster.arrive = () => undefined
    const spans: { from: number; to: number }[] = []
    run(sim, 470, () => {
      const active = sim.objectives.current !== null
      const span = spans.at(-1)
      if (active && (!span || span.to > 0)) spans.push({ from: sim.elapsed, to: 0 })
      if (!active && span?.to === 0) span.to = sim.elapsed
    })
    expect(spans.length).toBeGreaterThan(1)
    expect(spans[0].from).toBeGreaterThanOrEqual(39)
    for (let index = 1; index < spans.length; index++) expect(spans[index].from - spans[index - 1].to).toBeGreaterThanOrEqual(49)
  })
})

describe('the far ends of the building', () => {
  const isInBasement = ({ floor, room }: { floor: number; room: string }) => floor === -1 && room === 'archive'
  const highestFloors: Record<number, readonly number[]> = { 2: [1, 2, 3], 3: [1, 2, 3], 4: [4, 5, 6] }
  const isUpTheTower = ({ floor, room }: { floor: number; room: string }, night: number) => (highestFloors[night] ?? [7, 8, 9]).includes(floor) && room.startsWith('tower')

  it('are left alone on the first night and both visited in every run', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = createRng(seed)
      const [first, ...rest] = bottleNights.map((night) => pickDestination(rng, night))
      expect(first).toBeNull()
      expect(rest).not.toContain(null)
      expect(new Set(rest)).toEqual(new Set(['tower', 'libraryBasement']))
    }
  })

  it.each(teamsOn([1, 3, 5]).filter(({ night }) => night > 1))('one objective takes $size there on night $night', ({ night, size }) => {
    for (const seed of [1, 2, 3, 4]) {
      const { sim } = createTeam(size, seed, night)
      sim.monster.arrive = () => undefined
      const isThere = sim.objectives.destination === 'tower' ? isUpTheTower : isInBasement
      if (sim.objectives.plan[0] === 'lecture') {
        expect(sim.objectives.launch('lecture', sim.objectives.destination)).toBe(true)
        sim.objectives.lapse()
      }
      const [kind] = sim.objectives.plan
      run(sim, 90)
      const { current } = sim.objectives
      expect(current?.kind, `seed ${seed}`).toBe(kind)
      expect(isThere(current!.sites[0], night), `seed ${seed}`).toBe(true)
      expect(sim.objectives.destination).toBeNull()
    }
  })
})

describe('sites', () => {
  it.each(bottleNights)('stand in rooms that can be reached on night %i', (night) => {
    const open = createRegion(START, { doorPenalty: (door) => (passages[door]!.opensNight > night ? Infinity : 0) })
    for (const kind of siteKinds.filter((entry) => entry !== 'glass')) {
      const offered = listSiteRooms(kind, night)
      expect(offered.length, kind).toBeGreaterThan(1)
      for (const room of offered) {
        for (const mount of mountsIn(room)) {
          expect(open(standAt(mount)), `${kind} ${room.id}`).toBe(true)
          expect(canUse(standAt(mount), mount), `${kind} ${room.id}`).toBe(true)
          if (night === 1) expect(mount.floor === 1 && mount.x < 0).toBe(false)
        }
      }
    }
  })

  it('are far apart when they have to split people', () => {
    for (const kind of ['switches', 'code', 'vault', 'shutter', 'delivery'] as const) {
      for (let seed = 1; seed <= 8; seed++) {
        const { sim } = createTeam(2, seed, nightOf[kind])
        if (!sim.objectives.launch(kind)) continue
        const [first, second] = sim.objectives.current!.sites
        expect(first.room === second.room && first.floor === second.floor, kind).toBe(false)
        expect(walkBetween(first, second), kind).toBeGreaterThan(kind === 'shutter' ? 12 : 34)
        if (kind !== 'shutter') expect(walkBetween(first, second), kind).toBeLessThanOrEqual(110)
      }
    }
  })

  it('stay within a walk the time limit allows, also for a player on top of the tower', () => {
    let launched = 0
    for (let seed = 1; seed <= 8; seed++) {
      const { sim } = createTeam(1, seed, 5)
      const [player] = sim.standing()
      player.body = { floor: 9, x: -20, z: -12 }
      if (!sim.objectives.launch('switches')) continue
      launched++
      for (const site of sim.objectives.current!.sites) expect(measureWalk(site, player.body)).toBeLessThanOrEqual(170)
    }
    expect(launched).toBeGreaterThan(4)
  })

  it('refuse a player who is not there and ids that do not exist', () => {
    const { sim } = started('switches', 2)
    const [site] = listSites(sim)
    hold(sim, 'p0', site)
    expect(sim.players.get('p0')!.hold).toBeNull()
    put(sim, 'p0', standAt(site))
    sim.act('p0', { type: 'hold', kind: 'objective', site: 9999 })
    expect(sim.players.get('p0')!.hold).toBeNull()
    hold(sim, 'p0', site)
    expect(sim.players.get('p0')!.hold?.kind).toBe('objective')
  })
})

describe('playing an objective', () => {
  const matrix = objectiveKinds.flatMap((kind) => [1, 2, 3, 4].map((size) => ({ kind, size })))

  it.each(matrix)('$kind can be completed by $size', ({ kind, size }) => {
    for (const seed of [1, 3, 4]) {
      const { sim, team } = started(kind, size, seed)
      team.play(300, () => sim.objectives.current === null)
      expect(outcomes(team.events).at(-1), `seed ${seed}`).toBe('completed')
      expect(sim.deposited).toBe(team.events.filter(({ type }) => type === 'deposit').length)
      expect(sim.world.doorLocked).toEqual(sim.locks)
      if (size > 1 && splitting.includes(kind)) expect(outcomes(team.events), `seed ${seed}`).toContain('split')
    }
  })

  it.each(teamsOn(teamSizes))('pays in battery and a truce, not in bottles, on night $night with $size players', ({ night, size }) => {
    const { sim } = createTeam(size, 1, night)
    expect(sim.objectives.launch('switches')).toBe(true)
    const players = sim.standing()
    for (const player of players) Object.assign(player, { battery: 0.5, light: false })
    sim.objectives.current!.outcome = 'completed'
    sim.objectives.advance(0)
    expect(sim).toMatchObject({ deposited: 0, money: 0, hasTruce: true })
    expect(players.map(({ battery }) => battery)).toEqual(players.map(() => 0.75))
  })

  it('keeps him out of the building until the truce is over', () => {
    const { sim } = createTeam(1, 1, 1)
    sim.monster.arrive()
    sim.objectives.launch('switches')
    sim.objectives.plan = []
    sim.objectives.current!.outcome = 'completed'
    sim.objectives.advance(0)
    run(sim, OBJECTIVE_TRUCE_SECONDS - 1)
    expect(sim).toMatchObject({ hasTruce: true, monster: { state: 'absent' } })
    run(sim, 2)
    expect(sim.hasTruce).toBe(false)
    expect(sim.monster.state).not.toBe('absent')
  })

  it('pays nothing when it fails', () => {
    const { sim } = createTeam(1, 1, 1)
    sim.objectives.launch('switches')
    const [player] = sim.standing()
    player.battery = 0.5
    sim.objectives.current!.outcome = 'failed'
    sim.objectives.advance(0)
    expect(sim).toMatchObject({ deposited: 0, hasTruce: false })
    expect(player.battery).toBe(0.5)
  })

  const chores: readonly PlannedKind[] = objectiveKinds.filter((kind) => !['call', 'delivery', 'rollcall', 'lecture', 'beers', 'assignment'].includes(kind))

  it.each(chores.flatMap((kind) => [false, true].map((isReversed) => ({ kind, isReversed }))))('$kind can be done by one player while the other stays away, reversed: $isReversed', ({ kind, isReversed }) => {
    const { sim } = started(kind, 2)
    const events: GameEvent[] = []
    const sites = isReversed ? listSites(sim).toReversed() : listSites(sim)
    for (const { id } of sites) {
      const site = listSites(sim).find((entry) => entry.id === id)!
      const { code } = sim.snapshot('p0').objective!
      put(sim, 'p0', standAt(site))
      put(sim, 'p1', standAt(site))
      if (code) sim.act('p0', { type: 'code', site: id, digits: code })
      else hold(sim, 'p0', site)
      events.push(...run(sim, 6))
      put(sim, 'p1', START)
    }
    expect(outcomes(events)).toContain('completed')
  })

  it.each(chores)('%s keeps what a player finished before going down', (kind) => {
    const { sim } = started(kind, 2)
    const [first, second] = listSites(sim)
    put(sim, 'p1', standAt(first))
    put(sim, 'p0', standAt(first))
    hold(sim, 'p0', first)
    run(sim, 6)
    const { state } = listSites(sim)[0]
    expect(['done', 'engaged']).toContain(state)
    sim.capture(sim.players.get('p0')!)
    run(sim, 30)
    expect(listSites(sim)[0].state).toBe(state)
    expect(listSites(sim)[1]).toMatchObject({ id: second.id, progress: 0 })
  })

  it('call only answers to the named player, and only when alone', () => {
    const { sim } = started('call', 2)
    const [phone] = listSites(sim)
    const named = sim.snapshot().objective!.named!
    const other = named === 'p0' ? 'p1' : 'p0'
    put(sim, other, standAt(phone))
    hold(sim, other, phone)
    expect(sim.players.get(other)!.hold).toBeNull()
    put(sim, named, standAt(phone))
    hold(sim, named, phone)
    run(sim, 10)
    expect(listSites(sim)[0]).toMatchObject({ progress: 0, state: 'waiting', holder: named })
    put(sim, other, START)
    expect(outcomes(run(sim, 7))).toEqual(['split', 'completed'])
  })

  it('lets the switches be thrown minutes apart, by different players', () => {
    const { sim } = started('switches', 2)
    const [first, second] = listSites(sim)
    put(sim, 'p0', standAt(first))
    hold(sim, 'p0', first)
    run(sim, 2)
    expect(sim.players.get('p0')!.hold).toBeNull()
    put(sim, 'p0', START)
    run(sim, 60)
    expect(listSites(sim).map(({ state }) => state)).toEqual(['done', 'idle'])
    put(sim, 'p1', standAt(second))
    hold(sim, 'p1', second)
    expect(outcomes(run(sim, 2))).toContain('completed')
  })
})

describe('losing somebody mid-objective', () => {
  const findHolder = (sim: Simulation) => sim.objectives.current?.sites.find((site) => site.holder)?.holder ?? null

  function interrupted(kind: PlannedKind, size: number, seed: number) {
    const { sim, team } = started(kind, size, seed)
    team.play(200, () => findHolder(sim) !== null)
    const id = findHolder(sim)
    expect(id).not.toBeNull()
    return { sim, team, id: id! }
  }

  const troubles: Record<string, (sim: Simulation, team: Team, id: string) => void> = {
    leaves: (sim, _team, id) => sim.removePlayer(id),
    dies: (sim, _team, id) => {
      sim.capture(sim.players.get(id)!)
      sim.players.get(id)!.bleed = 0.05
    },
    'is downed': (sim, _team, id) => sim.capture(sim.players.get(id)!),
    'stops playing': (_sim, team, id) => team.idle.add(id),
    hides: (sim, team, id) => {
      const player = sim.players.get(id)!
      const [locker] = lockers.filter((entry) => entry.floor === player.body.floor).sort((a, b) => Math.hypot(a.x - player.body.x, a.z - player.body.z) - Math.hypot(b.x - player.body.x, b.z - player.body.z))
      put(sim, id, { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.8, z: locker.z + Math.cos(locker.yaw) * 0.8 })
      sim.act(id, { type: 'locker', id: locker.id })
      expect(player.status).toBe('hidden')
      team.idle.add(id)
    },
  }
  const matrix = objectiveKinds.flatMap((kind) => Object.keys(troubles).flatMap((trouble) => [2, 3].map((size) => ({ kind, trouble, size }))))

  it.each(matrix)('$kind goes on or ends when one of $size $trouble', ({ kind, trouble, size }) => {
    const isWon = [1, 2, 3].some((seed) => {
      const { sim, team, id } = interrupted(kind, size, seed)
      troubles[trouble](sim, team, id)
      const deadline = sim.elapsed + 330
      while (sim.objectives.current && sim.elapsed < deadline && sim.phase === 'playing') team.play(1)
      expect(sim.objectives.current).toBeNull()
      expect(outcomes(team.events).filter((state) => state !== 'started' && state !== 'split')).toHaveLength(1)
      if (trouble === 'leaves' || (trouble === 'dies' && kind !== 'shutter')) expect(outcomes(team.events)).toContain('completed')
      team.idle.clear()
      for (const player of sim.standing()) sim.act(player.id, { type: 'unhide' })
      return winsTheRest(sim, team)
    })
    expect(isWon).toBe(true)
  })

  it('names somebody else when the called player cannot come', () => {
    const { sim } = started('call', 3)
    const named = sim.snapshot().objective!.named!
    sim.capture(sim.players.get(named)!)
    run(sim, 0.2)
    const next = sim.snapshot().objective!.named
    expect(next).not.toBe(named)
    expect(sim.standing().map((player) => player.id)).toContain(next)
  })

  it('does not run the clock while a teammate is bleeding', () => {
    const { sim } = started('switches', 3)
    sim.capture(sim.players.get('p0')!)
    run(sim, 0.2)
    const before = sim.snapshot().objective!.left
    run(sim, 20)
    expect(sim.snapshot().objective!.left).toBeCloseTo(before, 5)
  })

  it('raises the shutters at once when somebody is downed behind them', () => {
    const { sim, team } = started('shutter', 2)
    team.idle.clear()
    team.play(150, () => sim.world.shutters.length > 0)
    expect(sim.world.shutters.length).toBe(2)
    const [a, b] = ['p0', 'p1'].map((id) => sim.players.get(id)!)
    const barriers = () => ({ doorPenalty: (door: number) => (sim.world.doorLocked[door] || descents.includes(door) ? Infinity : 0), shutters: sim.world.shutters })
    expect(findPath(a.body, b.body, barriers())).toBeNull()
    sim.capture(a)
    run(sim, 0.2)
    expect(sim.world.shutters).toEqual([])
    expect(findPath(b.body, a.body, barriers())).not.toBeNull()
    team.play(60, () => a.status !== 'downed')
    expect(a.status).toBe('active')
    expect(sim.world.shutters).toEqual([])
  })
})

describe('the shutters', () => {
  it('cut the building in two halves that both have their crank', () => {
    let cuts = 0
    for (let seed = 1; seed <= 12; seed++) {
      const locks = chooseLocks(seed, 1 + (seed % 6))
      const cut = chooseCut(createRng(seed), locks)
      if (!cut) continue
      cuts++
      const shut = new Set(cut.doors)
      const barriers = { doorPenalty: (door: number) => (shut.has(door) || locks[door] || descents.includes(door) ? Infinity : 0), shutters: cut.shutters }
      const isOpen = createRegion(START, { doorPenalty: (door) => (locks[door] || descents.includes(door) ? Infinity : 0) })
      const spots = rooms.flatMap((room) => mountsIn(room).slice(0, 1).map(standAt)).filter(isOpen)
      const west = spots.find((spot) => cut.sideOf(spot) === 0)!
      const east = spots.find((spot) => cut.sideOf(spot) === 1)!
      const [inWest, inEast] = [createRegion(west, barriers), createRegion(east, barriers)]
      for (const spot of spots) expect([inWest(spot), inEast(spot)]).toEqual(cut.sideOf(spot) === 0 ? [true, false] : [false, true])
    }
    expect(cuts).toBeGreaterThan(6)
  })

  it('never drop on a team that stays together', () => {
    const { sim } = started('shutter', 2)
    const [first] = listSites(sim)
    for (const id of ['p0', 'p1']) put(sim, id, standAt(first))
    const events = run(sim, sim.objectives.current!.limit + 5)
    expect(events.some((event) => event.type === 'shutter' && event.down)).toBe(false)
    expect(outcomes(events)).toEqual(['started', 'failed'])
  })

  it('need a crank turned on each side, one after the other, and rise again when nobody helps', () => {
    const fallen = () => {
      const { sim } = started('shutter', 2)
      const [first, second] = listSites(sim)
      put(sim, 'p0', standAt(first))
      put(sim, 'p1', standAt(second))
      run(sim, 4)
      expect(sim.world.shutters.length).toBe(2)
      hold(sim, 'p0', first)
      run(sim, 6)
      expect(listSites(sim).map(({ state }) => state)).toEqual(['done', 'idle'])
      return { sim, second }
    }
    const { sim, second } = fallen()
    run(sim, 20)
    hold(sim, 'p1', second)
    expect(outcomes(run(sim, 6))).toEqual(['completed'])
    expect(sim.world.shutters).toEqual([])
    const { sim: abandoned } = fallen()
    expect(outcomes(run(abandoned, abandoned.objectives.current!.limit + 5))).toEqual(['failed'])
    expect(abandoned.world.shutters).toEqual([])
  })

  it('stop players and sight, and tell the clients', () => {
    const { sim, team } = started('shutter', 2)
    team.play(150, () => sim.world.shutters.length > 0)
    const [{ floor, x1, z1, z2 }] = sim.worldState().shutters
    const west = { floor, x: x1 - 0.5, z: (z1 + z2) / 2 }
    const east = { ...west, x: x1 + 0.5 }
    expect(sim.world.move(west, 1.2, 0, PLAYER_RADIUS).x).toBeLessThan(x1)
    expect(sim.world.clear(floor, west, east, 1.5)).toBe(false)
    expect(team.events.filter((event) => event.type === 'shutter' && event.down)).toHaveLength(2)
  })
})

describe('the secret code', () => {
  function reading() {
    const room = new Room('ABCD', 3)
    const inboxes: string[][] = []
    const ids = ['Ada', 'Bo', 'Cy'].map((name) => {
      const inbox: string[] = []
      inboxes.push(inbox)
      let seen: unknown
      return room.join(name, (message) => {
        if (message.t === 'snapshot') inbox.push(JSON.stringify([(seen = patch(seen, message.change)), message.events]))
      })!
    })
    const { sim } = room
    sim.startNight(2)
    sim.monster.arrive = () => undefined
    expect(sim.objectives.launch('code')).toBe(true)
    const [terminal, keypad] = listSites(sim)
    put(sim, ids[0], standAt(terminal))
    put(sim, ids[1], standAt(keypad))
    room.act(ids[0], { type: 'hold', kind: 'objective', site: terminal.id })
    for (let time = 0; time < 3; time += 0.05) room.update(0.05)
    return { room, sim, ids, inboxes, terminal, keypad, code: sim.snapshot(ids[0]).objective!.code! }
  }

  it('is sent only to the player who read it', () => {
    const { sim, ids, inboxes, code } = reading()
    expect(code).toMatch(/^[0-9]{4}$/)
    const secret = `"code":"${code}"`
    expect(inboxes[0].some((message) => message.includes(secret))).toBe(true)
    for (const inbox of inboxes.slice(1)) {
      expect(inbox.some((message) => message.includes('"kind":"code"'))).toBe(true)
      expect(inbox.some((message) => message.includes(secret))).toBe(false)
    }
    expect(sim.snapshot().objective!.code).toBeNull()
    expect(sim.snapshot(ids[2]).objective!.code).toBeNull()
  })

  it('stays the same and stays known, also after the reader has gone down', () => {
    const { room, sim, ids, terminal, keypad, code } = reading()
    sim.capture(sim.players.get(ids[0])!)
    for (let time = 0; time < 5; time += 0.05) room.update(0.05)
    expect(sim.snapshot(ids[0]).objective!.code).toBe(code)
    put(sim, ids[2], standAt(terminal))
    room.act(ids[2], { type: 'hold', kind: 'objective', site: terminal.id })
    room.update(0.05)
    expect(sim.snapshot(ids[2]).objective!.code).toBe(code)
    put(sim, ids[2], standAt(keypad))
    room.act(ids[2], { type: 'code', site: keypad.id, digits: code })
    room.update(0.05)
    expect(sim.objectives.tally.completed).toBe(1)
  })

  it('sends somebody to read it again when everyone who knew it is gone', () => {
    const { sim, ids, terminal } = reading()
    sim.capture(sim.players.get(ids[0])!)
    run(sim, 0.2)
    const reader = listSites(sim)[0].assigned!
    expect(ids.slice(1)).toContain(reader)
    const snapshot = sim.snapshot(reader)
    const self = snapshot.players.find(({ id }) => id === reader)!
    const goal = listGoals(snapshot, self, []).find(({ kind }) => kind === 'objective')
    expect(goal!.places).toMatchObject([{ id: terminal.id }])
  })

  it('locks the keypad for a while after a wrong try, and only takes tries from people at it', () => {
    const { room, sim, ids, keypad, code } = reading()
    const wrong = code === '0000' ? '1111' : '0000'
    room.act(ids[2], { type: 'code', site: keypad.id, digits: code })
    expect(listSites(sim)[1].state).toBe('waiting')
    room.act(ids[1], { type: 'code', site: keypad.id, digits: wrong })
    room.act(ids[1], { type: 'code', site: keypad.id, digits: code })
    room.update(0.05)
    expect(listSites(sim)[1].state).toBe('denied')
    expect(sim.objectives.tally.completed).toBe(0)
  })

  it('reaches everyone when the reader sends it over the radio', () => {
    const { room, sim, ids, inboxes, keypad, code } = reading()
    put(sim, ids[0], START)
    room.act(ids[0], { type: 'relay' })
    room.act(ids[0], { type: 'relay' })
    for (let time = 0; time < 0.2; time += 0.05) room.update(0.05)
    const radio = JSON.stringify({ type: 'radio', digits: code, player: ids[0] })
    for (const [index, inbox] of inboxes.entries()) {
      expect(inbox.filter((message) => message.includes(radio))).toHaveLength(1)
      expect(sim.snapshot(ids[index]).objective!.code).toBe(code)
    }
    room.act(ids[1], { type: 'code', site: keypad.id, digits: code })
    room.update(0.05)
    expect(sim.objectives.tally.completed).toBe(1)
  })

  it('can only be sent by somebody who knows it', () => {
    const { room, sim, ids } = reading()
    sim.drain()
    room.act(ids[1], { type: 'relay' })
    expect(sim.drain().some((event) => event.type === 'radio')).toBe(false)
    expect(sim.snapshot(ids[1]).objective!.code).toBeNull()
  })

  it('draws Pantemannen to the sender when it is sent', () => {
    const { room, sim, ids } = reading()
    const reader = sim.players.get(ids[0])!.body
    const reachable = createRegion(reader)
    const spot = [6, 7, 8, 9]
      .flatMap((radius) => Array.from({ length: 24 }, (_, step) => ({ floor: reader.floor, x: reader.x + Math.sin((step * Math.PI) / 12) * radius, z: reader.z + Math.cos((step * Math.PI) / 12) * radius })))
      .find((body) => reachable(body) && !sim.world.clear(body.floor, body, reader, 1.6))!
    sim.monster.place(spot, false)
    expect(sim.monster.state).toBe('patrol')
    room.act(ids[0], { type: 'relay' })
    expect(sim.monster.state).toBe('investigate')
  })
})

describe('client messages', () => {
  const act = (action: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action }))

  it('accept well formed objective actions', () => {
    expect(act({ type: 'hold', kind: 'objective', site: 12 })).toMatchObject({ action: { site: 12 } })
    expect(act({ type: 'code', site: 11, digits: '0420' })).toMatchObject({ action: { digits: '0420' } })
    expect(act({ type: 'relay' })).toMatchObject({ action: { type: 'relay' } })
  })

  it.each([
    { type: 'hold', kind: 'objective' },
    { type: 'hold', kind: 'objective', site: -1 },
    { type: 'hold', kind: 'objective', site: 1.5 },
    { type: 'hold', kind: 'objective', site: '12' },
    { type: 'hold', kind: 'objective', site: 12, progress: 1 },
    { type: 'code', site: 11, digits: '' },
    { type: 'code', site: 11, digits: '12345' },
    { type: 'code', site: 11, digits: 'abcd' },
    { type: 'code', site: 11, digits: 1234 },
    { type: 'relay', site: 11 },
    { type: 'relay', digits: '0420' },
  ])('reject %j', (action) => {
    expect(act(action)).toBeNull()
  })
})

describe('targeting a site', () => {
  function facing(kind: PlannedKind, index: number, id = 'p0') {
    const { sim } = started(kind, 2)
    const site = listSites(sim)[index]
    const stand = standAt(site)
    put(sim, id, stand)
    const target = () => {
      const snapshot = sim.snapshot(id)
      const self = snapshot.players.find((player) => player.id === id)!
      return findTarget({ ...stand, eye: site.floor * 4 + 1.6, yaw: site.yaw + Math.PI, pitch: 0 }, { ...snapshot, world: sim.world, items: [], self })
    }
    return { sim, site, target }
  }

  it('offers a hold the simulation accepts, and only to one player at a time', () => {
    const { sim, site, target } = facing('switches', 0)
    const found = target()
    expect(found).toMatchObject({ kind: 'site', objective: 'switches', usable: true, site: { id: site.id } })
    sim.act('p0', found!.action)
    expect(sim.players.get('p0')!.hold?.kind).toBe('objective')
    sim.act('p0', { type: 'release' })
    put(sim, 'p1', standAt(site))
    hold(sim, 'p1', site)
    run(sim, 0.2)
    expect(target()).toMatchObject({ kind: 'site', usable: false })
  })

  it.each([0, 1])('offers place %i of the code to hold first, and to type on once the other has been read', (index) => {
    const { sim, site, target } = facing('code', index)
    expect(target()).toMatchObject({ kind: 'site', usable: true, action: { type: 'hold', site: site.id } })
    const other = listSites(sim)[1 - index]
    put(sim, 'p1', standAt(other))
    hold(sim, 'p1', other)
    run(sim, 2)
    expect(target()).toMatchObject({ kind: 'keypad', usable: true, action: { type: 'code', site: site.id } })
  })

  it('offers nothing once the objective is gone', () => {
    const { sim, target } = facing('switches', 0)
    sim.deposited = sim.quota
    expect(outcomes(run(sim, 0.2))).toContain('lapsed')
    expect(target()?.kind).not.toBe('site')
  })
})

describe('the words', () => {
  it('cover every objective and site without dashes', () => {
    const lines = [...objectiveKinds.flatMap((kind) => Object.values(strings.objectives[kind])), ...Object.values(siteText).flatMap((texts) => Object.values(texts)), ...Object.values(strings.steps).flatMap((step) => (typeof step === 'string' ? step : Object.values(step)))]
    expect(lines.every((line) => line.length > 0 && !/[\u2013\u2014*]/.test(line))).toBe(true)
  })

  it('tell the named player and the others different things', () => {
    const { sim } = started('call', 2)
    const objective = sim.snapshot().objective!
    const other = objective.named === 'p0' ? 'p1' : 'p0'
    const players = [{ id: objective.named!, name: 'Ada$&' }, { id: other, name: 'Bo' }]
    expect(describeStep(objective, players, objective.named!, null)).toMatchObject({ icon: 'phone', text: strings.steps.phone.together })
    expect(describeStep(objective, players, other, null)).toMatchObject({ icon: 'keepAway', text: fill(strings.steps.keepAway, { name: 'Ada$&' }) })
  })

  it('send two players to the two locks of the safe at once', () => {
    const { sim } = started('vault', 2)
    const [release, safe] = listSites(sim)
    const read = (id: string) => {
      const { objective, players } = sim.snapshot(id)
      return describeStep(objective!, players, id, null).text
    }
    put(sim, 'p1', standAt(safe))
    put(sim, 'p0', standAt(release))
    run(sim, 0.2)
    expect([read('p0'), read('p1')]).toEqual([strings.steps.release.go, strings.steps.safe.go])
    hold(sim, 'p1', safe)
    run(sim, 0.5)
    expect(read('p1')).toBe(strings.steps.safe.hold)
  })

  it.each([0, 1])('take a lone player from place %i of the code to the other one', (index) => {
    const { sim } = started('code', 1)
    const sites = listSites(sim)
    const [first, second] = [sites[index], sites[1 - index]]
    const step = () => {
      const snapshot = sim.snapshot('p0')
      const [self] = snapshot.players
      const guide = findGuide(self, listGoals(snapshot, self, []), sim.world)
      return describeStep(snapshot.objective!, snapshot.players, 'p0', guide)
    }
    put(sim, 'p0', standAt(first))
    run(sim, 0.2)
    expect(step().site!.id).toBe(first.id)
    hold(sim, 'p0', first)
    run(sim, 2)
    const { code } = sim.snapshot('p0').objective!
    expect(step()).toMatchObject({ text: fill(strings.steps.tell, { code: [...code!].join(' ') }), site: { id: second.id } })
  })

  it('give a player without a place of their own something to do', () => {
    const { sim } = started('code', 3)
    run(sim, 0.2)
    const { objective, players } = sim.snapshot()
    const spare = players.find(({ id }) => objective!.sites.every(({ assigned }) => assigned !== id))!
    expect(describeStep(objective!, players, spare.id, null).text).toBe(strings.steps.covered)
  })
})

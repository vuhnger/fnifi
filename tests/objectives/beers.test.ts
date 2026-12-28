import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { createRng } from '../../shared/common/rng.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { findPath } from '../../shared/map/nav.ts'
import { pubSeats } from '../../shared/map/pubSeats.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { BEERS, DRUNK_SECONDS, GUESTS, MAX_PLAYERS, RESPAWN_SECONDS, SPEED } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import type { Beers } from '../../shared/objectives/beers.ts'
import { createPlan } from '../../shared/objectives/plays.ts'
import { PUB, glassAt, pubSwitches } from '../../shared/objectives/pubPlaces.ts'
import { listSiteDoors, standAt } from '../../shared/objectives/sites.ts'
import { PUB_NIGHT, bottleNights } from '../support/nights.ts'
import { drink, lift, openPub, outside, viewPub, put, reach, run, walk } from '../support/pub.ts'
import { Team, createTeam, teamSizes } from '../support/team.ts'

const bar = { floor: -1, x: 107.3, z: -8 } as const
const doorIds = listSiteDoors(PUB).map(({ id }) => id)
const seeds = [1, 2, 3, 4, 5, 6]
const listOutcomes = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'objective' ? [event.state] : []))
const isShut = (sim: Simulation) => doorIds.every((id) => sim.world.doorLocked[id])
const findSwitches = (beers: Beers) => beers.sites.filter(({ kind }) => kind === 'switch')

function throwSwitches(sim: Simulation, beers: Beers, id = 'p0') {
  return run(sim, 40, () => sim.objectives.current === null, () => {
    const player = sim.players.get(id)!
    if (player.seat) sim.act(id, { type: 'rise' })
    if (player.hold || player.status !== 'active') return
    const site = findSwitches(beers).find(({ done }) => !done)
    if (!site) return
    put(sim, id, standAt(site))
    sim.act(id, { type: 'hold', kind: 'objective', site: site.id })
  })
}

describe('where and when', () => {
  it('has a place at the bar for everybody, and every switch and seat can be reached', () => {
    const stands = [...Array.from({ length: MAX_PLAYERS }, (_, index) => standAt(glassAt(index))), ...pubSwitches.map(standAt), ...pubSeats.map(({ stand }) => ({ floor: PUB.floor, ...stand }))]
    for (const stand of stands) {
      expect(isWalkable(stand), JSON.stringify(stand)).toBe(true)
      expect(findPath(stand, bar, { doorPenalty: () => Infinity }), JSON.stringify(stand)).not.toBeNull()
    }
  })

  it('comes on one night only, after something easier', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const night of bottleNights) expect(createPlan(createRng(seed), night).indexOf('beers')).toBe(night === PUB_NIGHT ? 1 : -1)
    }
  })

  it('is never skipped, however long somebody is down', () => {
    const { sim } = openPub(2)
    sim.objectives.lapse()
    sim.objectives.plan = ['beers']
    sim.players.get('p1')!.status = 'downed'
    for (let attempt = 0; attempt < 20; attempt++) expect(sim.objectives.launch('beers')).toBe(false)
    expect(sim.objectives.plan).toEqual(['beers'])
  })

  it('keeps the exit shut until it is done, and drops the rest once the bottles are in', () => {
    const { sim } = createTeam(1, 3, PUB_NIGHT)
    sim.monster.arrive = () => undefined
    sim.deposited = sim.quota
    expect(sim.objectives.plan).toHaveLength(3)
    expect(sim.exitOpen).toBe(false)
    run(sim, 6)
    expect(sim.objectives.current?.kind).toBe('beers')
    expect(sim.objectives.plan).toEqual([])
    run(sim, 120)
    expect(sim.objectives.current?.kind).toBe('beers')
    expect(sim.exitOpen).toBe(false)
    const beers = sim.objectives.current as Beers
    reach(sim, beers, 'guests')
    throwSwitches(sim, beers)
    expect(sim.exitOpen).toBe(true)
  })
})

describe('drinking', () => {
  it.each(teamSizes)('takes %i players through the evening', (size) => {
    const { sim, beers } = openPub(size)
    const events = [...reach(sim, beers, 'guests'), ...throwSwitches(sim, beers)]
    expect(listOutcomes(events)).toEqual(['completed'])
    expect(sim.objectives.hasTruce).toBe(true)
    expect(doorIds.map((id) => sim.world.doorLocked[id])).toEqual(doorIds.map((id) => sim.locks[id]))
  })

  it('is one glass at a time, each poured again after a while', () => {
    const { sim, beers } = openPub(1)
    lift(sim, beers, 'p0')
    run(sim, BEERS.seconds / 2)
    expect(sim.snapshot().objective!.sites[0]).toMatchObject({ kind: 'glass', holder: 'p0', state: 'held' })
    expect(sim.players.get('p0')!.hold!.progress).toBeCloseTo(0.5, 1)
    run(sim, BEERS.seconds / 2 + 0.2)
    expect(viewPub(sim).beers).toEqual({ p0: 1 })
    expect(sim.players.get('p0')!.hold).toBeNull()
    expect(sim.snapshot().objective!.sites).toHaveLength(0)
    run(sim, BEERS.refillSeconds)
    expect(sim.snapshot().objective!.sites).toHaveLength(1)
  })

  it('starts a glass over when it is put down, and never gives anybody one too many', () => {
    const { sim, beers } = openPub(2)
    lift(sim, beers, 'p0')
    run(sim, BEERS.seconds * 0.8)
    sim.act('p0', { type: 'release' })
    run(sim, 0.2)
    expect(beers.sites[0].charge).toBe(0)
    for (let round = 1; round < BEERS.each; round++) {
      for (const id of ['p0', 'p1']) lift(sim, beers, id)
      run(sim, BEERS.seconds + BEERS.refillSeconds + 0.4)
      expect(viewPub(sim).beers).toEqual({ p0: round, p1: round })
    }
    drink(sim, beers)
    expect(viewPub(sim).beers).toEqual({ p0: BEERS.each, p1: BEERS.each })
    lift(sim, beers, 'p0')
    expect(sim.players.get('p0')!.hold).toBeNull()
  })

  it('has everybody empty the last glass together', () => {
    const { sim, beers } = openPub(3)
    const isOnLast = () => ['p0', 'p1'].every((id) => viewPub(sim).beers[id] === BEERS.each - 1)
    run(sim, 20, isOnLast, () => ['p0', 'p1'].filter((id) => (viewPub(sim).beers[id] ?? 0) < BEERS.each - 1).forEach((id) => lift(sim, beers, id)))
    run(sim, 6, () => false, () => ['p0', 'p1'].forEach((id) => lift(sim, beers, id)))
    expect(viewPub(sim).missing).toEqual(['p2'])
    expect(sim.snapshot().objective!.sites.slice(0, 2).map(({ state }) => state)).toEqual(['waiting', 'waiting'])
    expect(viewPub(sim).beers.p0).toBe(BEERS.each - 1)
    drink(sim, beers)
    expect(viewPub(sim).beers).toEqual({ p0: BEERS.each, p1: BEERS.each, p2: BEERS.each })
  })

  it('goes on without somebody who never comes', () => {
    const { sim, beers } = openPub(3)
    const events = drink(sim, beers, ['p0', 'p1'], BEERS.patienceSeconds + 30)
    events.push(...run(sim, BEERS.patienceSeconds + 60, () => beers.stage === 'guests'))
    expect(beers.stage).toBe('guests')
    expect(viewPub(sim).beers.p2).toBeUndefined()
    expect(sim.players.get('p2')!.body.floor).not.toBe(-1)
    expect(listOutcomes([...events, ...throwSwitches(sim, beers)])).toEqual(['completed'])
  })

  it('makes nobody wait again after the last glass because one of them stands idle', () => {
    const { sim, beers } = openPub(2)
    lift(sim, beers, 'p0')
    run(sim, BEERS.seconds + 1)
    drink(sim, beers, ['p1'], BEERS.patienceSeconds + 40)
    expect(viewPub(sim).beers).toEqual({ p0: 1, p1: BEERS.each })
    run(sim, 1)
    expect(beers.stage).toBe('lull')
  })

  it.each(['disconnect', 'removePlayer'] as const)('does not wait for a player after %s', (leave) => {
    const { sim, beers } = openPub(2)
    sim[leave]('p1')
    drink(sim, beers, ['p0'], 20)
    run(sim, 10, () => beers.stage !== 'drink')
    expect(beers.stage).toBe('lull')
  })

  it('waits until nobody is down', () => {
    const { sim, beers } = openPub(2)
    put(sim, 'p1', outside)
    sim.capture(sim.players.get('p1')!)
    drink(sim, beers, ['p0'], 20)
    run(sim, 10)
    expect(beers.stage).toBe('drink')
    sim.players.get('p1')!.status = 'dead'
    run(sim, 1)
    expect(beers.stage).toBe('lull')
  })

  it('lets the dead come back and join in', () => {
    const { sim, beers } = openPub(2)
    sim.capture(sim.players.get('p1')!)
    run(sim, 200, () => sim.players.get('p1')!.status === 'active')
    expect(sim.time).toBeGreaterThan(RESPAWN_SECONDS)
    drink(sim, beers)
    expect(viewPub(sim).beers.p1 ?? 0).toBeGreaterThan(0)
  })

  it('does not go on while he is in there, and forgets no glass', () => {
    const { sim, beers } = openPub(2)
    drink(sim, beers, ['p0', 'p1'].slice(0, 1), 8)
    const before = viewPub(sim).beers.p0
    sim.monster.place({ ...bar, x: 112 }, false)
    sim.monster.state = 'chase'
    sim.monster.update = () => undefined
    sim.players.forEach((player) => (player.hold = null))
    drink(sim, beers)
    run(sim, 5)
    expect(viewPub(sim).beers).toEqual({ p0: BEERS.each, p1: BEERS.each })
    expect(before).toBeGreaterThan(0)
    expect(beers.stage).toBe('drink')
    expect(sim.objectives.hasTruce).toBe(false)
    sim.monster.vanish()
    run(sim, 1)
    expect(beers.stage).toBe('lull')
  })

  it('goes to the head and wears off', () => {
    const { sim, beers } = openPub(1)
    drink(sim, beers)
    const { drunk } = sim.snapshot().players[0]
    expect(drunk).toBeGreaterThan(BEERS.drunkSeconds * 2)
    expect(drunk).toBeLessThanOrEqual(DRUNK_SECONDS)
    sim.objectives.lapse()
    run(sim, DRUNK_SECONDS)
    expect(sim.snapshot().players[0].drunk).toBe(0)
  })

  it('refuses a glass from another floor, out of reach, in the wrong scene, on the wrong night and in a malformed message', () => {
    const { sim, beers } = openPub(1)
    const [glass] = beers.sites
    const [, light] = beers.sites
    const ask = (site: number) => {
      sim.act('p0', { type: 'hold', kind: 'objective', site })
      const { hold } = sim.players.get('p0')!
      sim.act('p0', { type: 'release' })
      return hold
    }
    for (const body of [{ ...standAt(glass), floor: 1 as const }, { ...bar, x: 112 }, outside]) {
      put(sim, 'p0', body)
      expect(ask(glass.id)).toBeNull()
    }
    put(sim, 'p0', standAt(light))
    expect(ask(light.id)).toBeNull()
    put(sim, 'p0', standAt(glass))
    expect(ask(glass.id + 9)).toBeNull()
    expect(ask(glass.id)).not.toBeNull()
    sim.startNight(PUB_NIGHT + 1)
    put(sim, 'p0', standAt(glass))
    expect(ask(glass.id)).toBeNull()
    const parse = (action: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action }))
    expect(parse({ type: 'hold', kind: 'objective', site: glass.id })).not.toBeNull()
    for (const site of ['1', null, -1, 1.5, {}, undefined]) expect(parse({ type: 'hold', kind: 'objective', site })).toBeNull()
    expect(parse({ type: 'hold', kind: 'objective', site: glass.id, beers: 3 })).toBeNull()
  })
})

describe('after the last glass', () => {
  it('shuts the doors, takes the light and leaves nobody a torch in the dark', () => {
    const { sim, beers } = openPub(3)
    reach(sim, beers, 'dark')
    expect(isShut(sim)).toBe(true)
    expect(sim.snapshot().players.every(({ light }) => !light)).toBe(true)
    run(sim, 30, () => beers.stage === 'guests')
    run(sim, 0.2)
    expect(sim.snapshot().players.every(({ light }) => light)).toBe(true)
    expect(sim.objectives.hasTruce).toBe(true)
  })

  it('happens at once when somebody makes for a door', () => {
    const { sim, beers } = openPub(2)
    reach(sim, beers, 'lull')
    put(sim, 'p1', { floor: -1, x: 109.05, z: -4.2 })
    run(sim, 0.1)
    expect(beers.stage).toBe('dark')
    expect(isShut(sim)).toBe(true)
  })

  it('shuts no door on somebody, but shuts it behind them', () => {
    const { sim, beers } = openPub(2)
    reach(sim, beers, 'lull')
    put(sim, 'p1', { floor: -1, x: 109.05, z: -2.3 })
    run(sim, 20, () => beers.stage !== 'lull')
    expect(sim.world.doorLocked[doorIds[0]]).toBe(false)
    expect(sim.world.doorLocked[doorIds[1]]).toBe(true)
    put(sim, 'p1', bar)
    run(sim, 0.1)
    expect(isShut(sim)).toBe(true)
  })

  it('differs from one night to the next', () => {
    const scripts = Array.from({ length: 12 }, (_, seed) => {
      const { sim, beers } = openPub(1, seed)
      const stages: string[] = []
      drink(sim, beers)
      run(sim, 40, () => beers.stage === 'guests', () => void (stages.at(-1) !== beers.stage && stages.push(beers.stage)))
      run(sim, 0.1)
      return { stages: stages.join(), isWatching: beers.guests.isWatching, switches: findSwitches(beers).map(({ x }) => x).join(), guests: viewPub(sim).guests.join() }
    })
    for (const key of ['stages', 'isWatching'] as const) expect(new Set(scripts.map((script) => script[key])).size).toBe(2)
    expect(new Set(scripts.map(({ switches }) => switches)).size).toBeGreaterThan(5)
    expect(new Set(scripts.map(({ guests }) => guests)).size).toBe(scripts.length)
  })

  it('fills the room but nobody sits where a player stands', () => {
    const { sim, beers } = openPub(7)
    reach(sim, beers, 'dark')
    put(sim, 'p0', { floor: -1, x: 116, z: -8 })
    put(sim, 'p1', { floor: -1, ...pubSeats[3].stand })
    run(sim, 30, () => beers.stage === 'guests')
    const { guests } = viewPub(sim)
    expect(guests.length).toBeGreaterThan(pubSeats.length / 2)
    for (const { body } of sim.players.values()) for (const seat of guests) expect(Math.hypot(pubSeats[seat].x - body.x, pubSeats[seat].z - body.z)).toBeGreaterThan(GUESTS.room)
  })

  const hurry = (sim: Simulation) => Math.max(0, ...viewPub(sim).risen.map(({ speed }) => speed))
  const pacing = (sim: Simulation, id: string, pace = 2.7, crouched = false) => () => walk(sim, id, pace, 107.4, sim.time % 6 < 3 ? -9.8 : -6, crouched)

  it.each(teamSizes)('comes slowly for %i players who only stand still', (size) => {
    const { sim, beers } = openPub(size)
    reach(sim, beers, 'guests')
    let fastest = 0
    const follow = () => void (fastest = Math.max(fastest, hurry(sim)))
    expect(run(sim, 60, () => [...sim.players.values()].some(({ seat }) => seat !== null), follow).filter(({ type }) => type === 'seated')).toHaveLength(1)
    expect(run(sim, GUESTS.restSeconds / 2, () => false, follow).filter(({ type }) => type === 'seated').length).toBeLessThan(2)
    expect(fastest).toBe(GUESTS.drift)
  })

  it.each(teamSizes)('sends enough after %i players', (size) => {
    const { sim, beers } = openPub(size)
    reach(sim, beers, 'guests')
    let most = 0
    run(sim, 40, () => sim.objectives.current === null, () => void (most = Math.max(most, viewPub(sim).risen.length)))
    expect(most).toBe(size >= GUESTS.secondFrom ? 2 : 1)
  })

  it('shows the risen to lookouts only', () => {
    const { sim, beers } = openPub(3)
    reach(sim, beers, 'guests')
    run(sim, 40, () => viewPub(sim).risen.length > 0)
    sim.capture(sim.players.get('p1')!)
    const risen = viewPub(sim).risen.map(({ floor, x, z, yaw }) => ({ floor, x, z, yaw }))
    expect(risen.length).toBeGreaterThan(0)
    expect(sim.snapshot('p1').lookout!.hunters).toEqual(risen)
    expect(sim.snapshot('p0').lookout).toBeNull()
  })

  it('never hurries after somebody who sneaks, and is slower than them', () => {
    expect(GUESTS.drift).toBeLessThan(SPEED.crouch)
    for (const seed of seeds) {
      const { sim, beers } = openPub(1, seed)
      reach(sim, beers, 'guests')
      const sneak = pacing(sim, 'p0', SPEED.crouch, true)
      let fastest = 0
      run(sim, 60, () => sim.players.get('p0')!.status !== 'active', () => {
        sneak()
        fastest = Math.max(fastest, hurry(sim))
      })
      expect(fastest, `seed ${seed}`).toBe(GUESTS.drift)
    }
  })

  it('is not fooled by somebody who runs and says they sneak', () => {
    const { sim, beers } = openPub(1)
    reach(sim, beers, 'guests')
    run(sim, 60, () => hurry(sim) > GUESTS.drift, pacing(sim, 'p0', SPEED.sprint, true))
    expect(hurry(sim)).toBeGreaterThan(GUESTS.drift)
  })

  it.each([2.7, 5])('rushes at whoever moves at %f while watched, sits them down and lets them up again', (pace) => {
    for (const seed of seeds) {
      const { sim, beers } = openPub(2, seed)
      reach(sim, beers, 'guests')
      put(sim, 'p1', { floor: -1, x: 107.3, z: -6.2 })
      const step = pacing(sim, 'p0', pace)
      let fastest = 0
      const events = run(sim, 90, () => sim.players.get('p0')!.seat !== null, () => {
        step()
        fastest = Math.max(fastest, hurry(sim))
      })
      expect(events, `seed ${seed}`).toContainEqual({ type: 'seated', player: 'p0' })
      expect(fastest).toBeGreaterThanOrEqual(GUESTS.pace)
      sim.act('p0', { type: 'rise' })
      expect(sim.players.get('p0')).toMatchObject({ seat: null, status: 'active' })
    }
  })

  it('sits nobody down next to somebody who has risen', () => {
    for (const seed of seeds) {
      const { sim, beers } = openPub(3, seed)
      reach(sim, beers, 'guests')
      const seated = run(sim, 60, () => [...sim.players.values()].some(({ seat }) => seat !== null)).find(({ type }) => type === 'seated')
      const { body } = sim.players.get((seated as { player: string }).player)!
      for (const riser of viewPub(sim).risen) expect(distance(riser, body), `seed ${seed}`).toBeGreaterThan(GUESTS.seatedDistance)
    }
  })

  it('lets everybody walk while the guests drink', () => {
    for (const seed of seeds) {
      const { sim, beers } = openPub(1, seed)
      reach(sim, beers, 'guests')
      const pace = pacing(sim, 'p0')
      let fastest = 0
      run(sim, 60, () => sim.phase !== 'playing', () => {
        if (beers.guests.isWatching) return
        pace()
        fastest = Math.max(fastest, hurry(sim))
      })
      expect(fastest, `seed ${seed}`).toBeLessThanOrEqual(GUESTS.drift)
    }
  })

  it.each([1, 3, 7])('can be left by %i who sneak and keep away', (size) => {
    for (const seed of seeds) {
      const { sim, beers } = openPub(size, seed)
      reach(sim, beers, 'guests')
      const team = new Team(sim)
      team.play(120, () => sim.objectives.current === null)
      expect(listOutcomes(team.events), `seed ${seed}`).toEqual(['completed'])
      expect(sim.phase, `seed ${seed}`).toBe('playing')
    }
  })

  it('gives a player alone more chances than one before it is over', () => {
    const { sim, beers } = openPub(1)
    reach(sim, beers, 'guests')
    const pace = pacing(sim, 'p0')
    const events = run(sim, 900, () => false, () => {
      sim.act('p0', { type: 'rise' })
      pace()
    })
    const count = (type: GameEvent['type']) => events.filter((event) => event.type === type).length
    expect(count('fainted')).toBe(2)
    expect(count('seated')).toBe((GUESTS.strikes - 1) * 2)
    expect(sim.phase).toBe('lost')
  })

  it('lets the others help somebody who fainted', () => {
    const { sim, beers } = openPub(2)
    reach(sim, beers, 'guests')
    put(sim, 'p1', { floor: -1, x: 107.3, z: -6.2 })
    const pace = pacing(sim, 'p0')
    run(sim, 400, () => sim.players.get('p0')!.status === 'downed', () => {
      sim.act('p0', { type: 'rise' })
      pace()
    })
    expect(sim.players.get('p0')!.status).toBe('downed')
    put(sim, 'p1', { floor: -1, ...pubSeats.at(-1)!.stand })
    run(sim, 30, () => viewPub(sim).risen.every((riser) => distance(riser, sim.players.get('p0')!.body) > GUESTS.seatedDistance))
    sim.act('p1', { type: 'rise' })
    put(sim, 'p1', sim.players.get('p0')!.body)
    sim.act('p1', { type: 'hold', kind: 'revive', player: 'p0' })
    run(sim, 10, () => sim.players.get('p0')!.status === 'active')
    expect(sim.players.get('p0')!.status).toBe('active')
    expect(listOutcomes(throwSwitches(sim, beers))).toEqual(['completed'])
  })

  it('ends and opens the doors when nobody inside is left standing', () => {
    const { sim, beers } = openPub(3)
    reach(sim, beers, 'lull')
    put(sim, 'p2', outside)
    run(sim, 40, () => beers.stage === 'guests')
    sim.capture(sim.players.get('p0')!)
    expect(sim.objectives.current).toBe(beers)
    sim.disconnect('p1')
    expect(listOutcomes(run(sim, 1))).toEqual(['completed'])
    expect(isShut(sim)).toBe(false)
  })

  it('cannot be ended from outside', () => {
    const { sim, beers } = openPub(2)
    reach(sim, beers, 'lull')
    put(sim, 'p1', outside)
    run(sim, 40, () => beers.stage === 'guests')
    for (const site of findSwitches(beers)) {
      sim.act('p1', { type: 'hold', kind: 'objective', site: site.id })
      expect(sim.players.get('p1')!.hold).toBeNull()
    }
    expect(sim.snapshot().objective!.sites.some(({ assigned }) => assigned === 'p1')).toBe(false)
  })

  it('gives the power back with the lights and lets everybody up', () => {
    const { sim, beers } = openPub(2)
    reach(sim, beers, 'guests')
    sim.setPower(false)
    sim.sit(sim.players.get('p1')!, { x: pubSeats[0].x, z: pubSeats[0].z, yaw: 0, stand: { floor: -1, ...pubSeats[0].stand } })
    throwSwitches(sim, beers)
    expect(sim.powered).toBe(true)
    expect(sim.players.get('p1')!.seat).toBeNull()
  })
})

describe('the night', () => {
  it.each(teamSizes)('can still be won by %i', { timeout: 60_000 }, (size) => {
    const { sim, team } = createTeam(size, size + 1, PUB_NIGHT)
    team.play(900)
    expect(team.events.some((event) => event.type === 'objective' && event.kind === 'beers' && event.state === 'completed')).toBe(true)
    expect(sim.phase).toBe('won')
  })
})

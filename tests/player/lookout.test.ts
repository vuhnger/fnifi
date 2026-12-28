import { describe, expect, it } from 'vitest'
import { START } from '../../shared/map/building.ts'
import { isWalkable, nearestWalkable } from '../../shared/map/grid.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { BLEED_SECONDS, MARK, MAX_PLAYERS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { Action, PlayerStatus } from '../../shared/game/state.ts'
import { SPACE_FLOOR } from '../../shared/map/universe.ts'
import { POND_FLOOR, isInPond } from '../../shared/map/pond.ts'
import { createCrew, skipStages } from '../support/divers.ts'
import { runUntil } from '../support/run.ts'
import { LOBBY } from '../support/places.ts'

const DESK = nearestWalkable({ floor: 1, x: 40, z: 6 })
const OUTSIDE = { floor: 5, x: 100, z: 10 } as const

function gather(size: number, night = 1) {
  const sim = new Simulation(1)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `P${index}`)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  const players = [...sim.players.values()]
  return { sim, players }
}

const mark = (sim: Simulation, player = 'p0', place: object = DESK) => sim.act(player, { type: 'mark', ...place } as Action)
const visibleMarks = (sim: Simulation, viewer: string) => sim.snapshot(viewer).marks
const viewers = (sim: Simulation) => [...sim.players.keys()].filter((id) => sim.snapshot(id).lookout !== null)

describe('the lookout', () => {
  const sizes = Array.from({ length: MAX_PLAYERS - 1 }, (_, index) => index + 2)

  it.each(sizes)('is whoever is out among %i, and nobody who is still walking', (size) => {
    const { sim, players } = gather(size)
    expect(viewers(sim)).toEqual([])
    for (const player of players.slice(0, -1)) {
      sim.capture(player)
      expect(viewers(sim)).toEqual(players.filter(({ status }) => status === 'downed').map(({ id }) => id))
    }
    sim.capture(players.at(-1)!)
    expect(sim.phase).toBe('lost')
    expect(viewers(sim)).toEqual([])
  })

  it.each([
    ['active', false],
    ['hidden', false],
    ['downed', true],
    ['dead', true],
    ['waiting', true],
    ['left', false],
    ['away', false],
  ] satisfies [PlayerStatus, boolean][])('sees the hunters while %s: %s', (status, isLookout) => {
    const { sim, players: [player] } = gather(2)
    sim.monster.place(DESK, false)
    player.status = status
    const { lookout } = sim.snapshot(player.id)
    if (isLookout) expect(lookout!.hunters).toMatchObject([DESK])
    else expect(lookout).toBeNull()
  })

  it('is never somebody alone', () => {
    const { sim, players: [player] } = gather(1)
    sim.monster.place(DESK, false)
    sim.capture(player)
    expect(player).toMatchObject({ status: 'downed', recovering: true })
    expect(sim.snapshot(player.id).lookout).toBeNull()
    mark(sim)
    expect(visibleMarks(sim, player.id)).toEqual([])
  })

  it('sees no hunter before one has come', () => {
    const { sim, players: [player] } = gather(2)
    sim.capture(player)
    expect(sim.snapshot(player.id).lookout!.hunters).toEqual([])
  })

  it('sees the possessed as a hunter', () => {
    const { sim, players: [player, friend] } = gather(3)
    sim.capture(player)
    sim.possession.view = () => ({ ...LOBBY, name: friend.name, look: friend.look, yaw: 1, speed: 0, state: 'hunt', left: 9, grip: 0 })
    expect(sim.snapshot(player.id).lookout!.hunters).toEqual([{ ...LOBBY, yaw: 1 }])
  })

  it('sees the Lecturer as a hunter', () => {
    const { sim, players: [player] } = gather(3)
    sim.capture(player)
    sim.lecturer.write({ ...LOBBY, yaw: 1 })
    expect(sim.snapshot(player.id).lookout!.hunters).toEqual([{ ...LOBBY, yaw: 1 }])
  })

  it('sees the follower only as the snapshot shows it', () => {
    const { sim, players: [player, friend] } = gather(3)
    sim.capture(player)
    sim.follower.view = (viewer) => (viewer === friend.id ? null : { ...LOBBY, yaw: 1, speed: 0, state: 'follow', target: friend.id })
    expect(sim.snapshot(player.id).lookout!.hunters).toEqual([{ ...LOBBY, yaw: 1 }])
    sim.capture(friend)
    expect(sim.snapshot(friend.id).lookout!.hunters).toEqual([])
  })

  it('stops the moment they are on their feet again', () => {
    const { sim, players: [player, friend] } = gather(2)
    sim.capture(player)
    friend.body = { ...player.body, x: player.body.x + 1 }
    sim.act(friend.id, { type: 'hold', kind: 'revive', player: player.id })
    runUntil(sim, 10, () => player.status === 'active')
    expect(player.status).toBe('active')
    expect(sim.snapshot(player.id).lookout).toBeNull()
    mark(sim)
    expect(visibleMarks(sim, friend.id)).toEqual([])
  })

  it.each(['downed', 'dead'] as const)('goes on after a lost connection while %s', (status) => {
    const { sim, players: [player, friend] } = gather(2)
    sim.capture(player)
    if (status === 'dead') runUntil(sim, BLEED_SECONDS + 1, () => player.status === 'dead')
    sim.disconnect(player.id)
    mark(sim)
    expect(visibleMarks(sim, friend.id)).toEqual([])
    expect(sim.snapshot(player.id).lookout).toBeNull()
    sim.reconnect(player.id)
    expect(player.status).toBe(status)
    expect(sim.snapshot(player.id).lookout).not.toBeNull()
  })

  it('is somebody who joins during a night, until the next one', () => {
    const { sim } = gather(2)
    sim.addPlayer('late', 'Late')
    mark(sim, 'late')
    expect(visibleMarks(sim, 'p0')).toMatchObject([{ player: 'late' }])
    sim.startNight(2)
    expect(sim.snapshot('late')).toMatchObject({ lookout: null, marks: [] })
  })
})

describe('a mark', () => {
  function watch(size = 3) {
    const { sim, players } = gather(size)
    sim.capture(players[0])
    return { sim, players }
  }

  it('reaches everybody who is still in the building, and nobody else', () => {
    const { sim, players: [player, friend, other] } = watch()
    mark(sim)
    for (const { id } of [player, friend, other]) expect(visibleMarks(sim, id)).toEqual([{ player: 'p0', ...DESK, since: sim.time }])
    for (const status of ['left', 'away'] as const) {
      other.status = status
      expect(visibleMarks(sim, other.id)).toEqual([])
    }
    Object.assign(other, { status: 'active', taken: 'possessed' })
    expect(visibleMarks(sim, other.id)).toEqual([])
    expect(sim.snapshot().marks).toEqual([])
  })

  it('leaves no trace in what everybody is told', () => {
    const { sim } = watch()
    sim.drain()
    mark(sim)
    expect(sim.drain()).toEqual([])
  })

  it('is gone after a few seconds and can be placed again after a pause', () => {
    const { sim } = watch()
    mark(sim)
    const [first] = visibleMarks(sim, 'p1')
    mark(sim, 'p0', LOBBY)
    expect(visibleMarks(sim, 'p1')).toEqual([first])
    runUntil(sim, MARK.seconds + 0.1)
    expect(visibleMarks(sim, 'p1')).toEqual([])
    mark(sim, 'p0', LOBBY)
    expect(visibleMarks(sim, 'p1')).toEqual([])
    expect(sim.snapshot('p0').lookout!.restSeconds).toBeGreaterThan(0)
    runUntil(sim, MARK.restSeconds)
    expect(sim.snapshot('p0').lookout!.restSeconds).toBe(0)
    mark(sim, 'p0', LOBBY)
    expect(visibleMarks(sim, 'p1')).toMatchObject([LOBBY])
  })

  it('is one for each lookout', () => {
    const { sim, players } = watch(4)
    sim.capture(players[1])
    mark(sim)
    mark(sim, 'p1', LOBBY)
    expect(visibleMarks(sim, 'p3')).toMatchObject([{ player: 'p0', ...DESK }, { player: 'p1', ...LOBBY }])
    sim.removePlayer('p0')
    expect(visibleMarks(sim, 'p3')).toMatchObject([{ player: 'p1' }])
  })

  it('cannot come from somebody who is walking or who has left', () => {
    const { sim, players: [, friend] } = watch()
    for (const status of ['active', 'hidden', 'left', 'away'] as const) {
      friend.status = status
      mark(sim, friend.id)
      expect(visibleMarks(sim, 'p0'), status).toEqual([])
    }
    mark(sim, 'nobody')
    expect(visibleMarks(sim, 'p0')).toEqual([])
  })

  it('makes no noise', () => {
    const { sim } = watch()
    sim.noise = () => expect.unreachable()
    mark(sim)
    expect(visibleMarks(sim, 'p1')).toHaveLength(1)
  })

  it('moves off a wall to where somebody can stand, and is refused off the map', () => {
    const { sim } = watch()
    mark(sim, 'p0', OUTSIDE)
    expect(visibleMarks(sim, 'p1')).toEqual([])
    expect(sim.snapshot('p0').lookout!.restSeconds).toBe(0)
    const wall = Array.from({ length: 100 }, (_, index) => ({ ...START, x: START.x + index * 0.1 })).find((place) => !isWalkable(place))!
    mark(sim, 'p0', wall)
    expect(isWalkable(visibleMarks(sim, 'p1')[0])).toBe(true)
  })

  it.each([
    ['fine', DESK, true],
    ['without a floor', { x: 1, z: 1 }, false],
    ['in space', { ...DESK, floor: SPACE_FLOOR }, false],
    ['on half a floor', { ...DESK, floor: 0.5 }, false],
    ['far away', { ...DESK, x: 1e6 }, false],
    ['nowhere', { ...DESK, z: null }, false],
    ['as text', { ...DESK, x: '40' }, false],
    ['for somebody else', { ...DESK, player: 'p1' }, false],
  ])('is read by the server when it is %s: %s', (_, place, isValid) => {
    expect(parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'mark', ...place } })) !== null).toBe(isValid)
  })
})

describe('the lookout over the pond', () => {
  it.each([['stalk', 1], ['lurk', 0]] as const)('sees what swims there when it is in %s', (state, count) => {
    const { sim, players } = createCrew(2)
    skipStages(sim, 'valves')
    players[0].status = 'downed'
    Object.assign(sim.diving.lurker, { state })
    expect(sim.snapshot('p0').lookout!.hunters.filter(isInPond)).toHaveLength(count)
  })

  it('cannot mark a place in the water', () => {
    const { sim, players } = createCrew(2)
    players[0].status = 'downed'
    mark(sim, 'p0', { floor: POND_FLOOR, x: 230, z: 230 })
    expect(visibleMarks(sim, 'p1')).toEqual([])
  })
})

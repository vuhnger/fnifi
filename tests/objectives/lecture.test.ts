import { describe, expect, it } from 'vitest'
import { roomAt } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { findPath } from '../../shared/map/nav.ts'
import { KIDNAPPING, LECTURE } from '../../shared/game/rules.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { createRng } from '../../shared/common/rng.ts'
import { hallsOn } from '../../shared/objectives/halls.ts'
import { createPlan } from '../../shared/objectives/plays.ts'
import { carry } from '../support/bot.ts'
import { attend, createLecture, look, reachStage, takeSeat, takeSeats } from '../support/hall.ts'
import { bottleNights } from '../support/nights.ts'

const getView = (sim: Simulation) => sim.snapshot('p0').objective!.lecture!
const listOutcomes = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'objective' && event.state !== 'started' ? [event.state] : []))
const cutSeconds = KIDNAPPING.enterAt + KIDNAPPING.walkSeconds + KIDNAPPING.grabSeconds + KIDNAPPING.haulSeconds + KIDNAPPING.restSeconds
const listPossessed = (sim: Simulation) => [...sim.players.values()].filter(({ taken }) => taken === 'possessed')

describe('where and when', () => {
  it('has halls with a seat for everybody from the third night on', () => {
    for (const night of bottleNights.filter((each) => each >= 3)) {
      const halls = hallsOn(night)
      expect(halls.length).toBeGreaterThan(2)
      for (const { floor, room, seats, outside, door } of halls) {
        expect(roomAt(floor, outside.x, outside.z)?.id).not.toBe(room)
        for (const { stand } of seats) {
          expect(roomAt(floor, stand.x, stand.z)?.id).toBe(room)
          expect(findPath(outside, stand, { doorPenalty: (id) => (id === door.id ? 0 : Infinity) })).not.toBeNull()
        }
      }
    }
  })

  it('is certain on the fourth night, possible on the third and fifth, and never earlier', () => {
    const plans = Array.from({ length: 60 }, (_, seed) => new Map(bottleNights.map((night) => [night, createPlan(createRng(seed), night)])))
    const share = (night: number) => plans.filter((plan) => plan.get(night)!.includes('lecture')).length / plans.length
    expect([1, 2].map(share)).toEqual([0, 0])
    expect(share(4)).toBe(1)
    for (const night of [3, 5]) {
      expect(share(night)).toBeGreaterThan(0.2)
      expect(share(night)).toBeLessThan(0.8)
    }
  })

  it('waits for a chance to start instead of being skipped', () => {
    const { sim } = createLecture(2)
    sim.objectives.lapse()
    sim.objectives.plan = ['lecture']
    sim.players.get('p1')!.status = 'downed'
    for (let attempt = 0; attempt < 20; attempt++) expect(sim.objectives.launch('lecture')).toBe(false)
    expect(sim.objectives.plan).toEqual(['lecture'])
  })
})

describe('taking a seat', () => {
  it('begins once everybody sits, and names who does not', () => {
    const { sim, lecture } = createLecture(3)
    takeSeat(sim, lecture, 'p0', 0)
    takeSeat(sim, lecture, 'p1', 1)
    attend(sim, lecture, 3)
    expect(lecture.stage).toBe('gather')
    expect(getView(sim)).toMatchObject({ missing: ['p2'], shown: 0 })
    takeSeat(sim, lecture, 'p2', 2)
    attend(sim, lecture, 1)
    expect(lecture.stage).toBe('watch')
    expect(getView(sim).missing).toEqual([])
  })

  it('gives one seat to one player and the next to another', () => {
    const { sim, lecture } = createLecture(2)
    takeSeat(sim, lecture, 'p0', 0)
    attend(sim, lecture, 1)
    takeSeat(sim, lecture, 'p1', 0)
    attend(sim, lecture, 1)
    expect(sim.players.get('p1')!.seat).toBeNull()
  })

  it('does not begin while he is after somebody or somebody is down', () => {
    const { sim, lecture } = createLecture(3)
    sim.monster.place({ ...lecture.hall.outside }, false)
    sim.monster.state = 'chase'
    sim.monster.update = () => undefined
    takeSeats(sim, lecture)
    attend(sim, lecture, 3)
    expect(getView(sim).missing).toEqual([])
    expect(lecture.stage).toBe('gather')
    sim.monster.vanish()
    sim.players.get('p2')!.status = 'downed'
    sim.players.get('p2')!.bleed = 30
    attend(sim, lecture, 2)
    expect(lecture.stage).toBe('gather')
  })

  it('lets anybody get up, back where they stood, and shows nothing until they return', () => {
    const { sim, lecture } = createLecture(2)
    reachStage(sim, lecture, 'watch')
    attend(sim, lecture, 5)
    sim.act('p0', { type: 'rise' })
    expect(sim.players.get('p0')).toMatchObject({ seat: null, body: lecture.hall.seats[0].stand })
    attend(sim, lecture, 0.2)
    const { shown } = getView(sim)
    attend(sim, lecture, 4)
    expect(getView(sim)).toMatchObject({ shown, missing: ['p0'] })
    takeSeat(sim, lecture, 'p0', 0)
    attend(sim, lecture, 3)
    expect(getView(sim).shown).toBeGreaterThan(shown + 1)
    expect(parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'rise' } }))).not.toBeNull()
  })

  it('can be taken again at once by whoever got up', () => {
    const { sim, lecture } = createLecture(2)
    takeSeat(sim, lecture, 'p0', 0)
    attend(sim, lecture, 1)
    sim.act('p0', { type: 'rise' })
    takeSeat(sim, lecture, 'p0', 0)
    attend(sim, lecture, 1)
    expect(sim.players.get('p0')!.seat).not.toBeNull()
  })

  it('cannot be used to do anything else', () => {
    const { sim, lecture } = createLecture(2)
    carry(sim.players.get('p0')!, ['bottle'])
    reachStage(sim, lecture, 'watch')
    sim.act('p0', { type: 'throw', yaw: 0, pitch: 0 })
    expect(sim.players.get('p0')!.bag).toEqual(['bottle'])
    const { body } = sim.players.get('p0')!
    sim.applyInput('p0', { ...body, x: body.x + 0.1, yaw: 0, pitch: 0, crouched: false, height: 0, light: true })
    expect(sim.players.get('p0')!.body).toEqual(body)
  })
})

describe('watching', () => {
  it('stops for whoever looks away longer than a moment', () => {
    const { sim, lecture } = createLecture(3)
    reachStage(sim, lecture, 'watch')
    const createTurnedLook = (turn: number) => (id: string) => look(sim, lecture, id, id === 'p1' ? turn : 0)
    attend(sim, lecture, LECTURE.lookAwaySeconds * 0.7, undefined, createTurnedLook(2))
    expect(getView(sim).missing).toEqual([])
    attend(sim, lecture, 1, undefined, createTurnedLook(2))
    expect(getView(sim).missing).toEqual(['p1'])
    const { shown } = getView(sim)
    attend(sim, lecture, 3, undefined, createTurnedLook(-2))
    expect(getView(sim).shown).toBe(shown)
    attend(sim, lecture, 1, undefined, createTurnedLook(0.3))
    expect(getView(sim)).toMatchObject({ missing: [] })
    expect(getView(sim).shown).toBeGreaterThan(shown)
  })

  it('fails when they never watch it to the end', () => {
    const { sim, lecture } = createLecture(2)
    reachStage(sim, lecture, 'watch')
    const events = attend(sim, lecture, LECTURE.seconds + LECTURE.spareSeconds + 2, undefined, (id) => look(sim, lecture, id, 3))
    expect(listOutcomes(events)).toEqual(['failed'])
  })

  it('goes on without a player who loses the connection, and waits for one who comes back', () => {
    const { sim, lecture } = createLecture(3)
    reachStage(sim, lecture, 'watch')
    sim.disconnect('p1')
    attend(sim, lecture, 2)
    expect(getView(sim).missing).toEqual([])
    sim.reconnect('p1')
    attend(sim, lecture, 0.2)
    expect(sim.players.get('p1')!.seat).toBeNull()
    expect(getView(sim).missing).toEqual(['p1'])
    sim.addPlayer('late', 'Late')
    takeSeat(sim, lecture, 'p1', 1)
    attend(sim, lecture, 1)
    expect(getView(sim).missing).toEqual([])
  })
})

describe('the cut', () => {
  it('shows him walk in, take one of them and drag them out of the door', () => {
    for (const size of [1, 2, 4]) {
      const { sim, lecture } = createLecture(size, size)
      reachStage(sim, lecture, 'cut')
      const victim = sim.players.get(getView(sim).victim!)!
      const states = new Set<string>()
      let nearest = Infinity
      const from = sim.elapsed
      const events = attend(sim, lecture, 15, () => lecture.stage === 'hunt', (id) => {
        look(sim, lecture, id)
        const { body, state } = sim.monster
        states.add(state)
        if (state === 'attack') nearest = Math.min(nearest, Math.hypot(body.x - victim.body.x, body.z - victim.body.z))
        for (const player of sim.players.values()) expect(player.status).toBe('active')
      })
      expect(sim.elapsed - from).toBeCloseTo(cutSeconds, 0)
      expect(sim.elapsed - from).toBeGreaterThan(8)
      expect(sim.elapsed - from).toBeLessThanOrEqual(12.1)
      expect([...states]).toEqual(expect.arrayContaining(size === 1 ? ['patrol', 'attack'] : ['patrol', 'attack', 'drag']))
      expect(nearest).toBeLessThan(1.6)
      expect(events).toContainEqual(expect.objectContaining({ type: 'door', door: lecture.hall.door.id, open: true }))
      expect(victim.seat).toBeNull()
      expect(sim.monster.state).toBe('absent')
      expect(sim.possession.isActive).toBe(true)
      expect(listPossessed(sim)).toEqual(size === 1 ? [] : [victim])
      expect([...sim.players.values()].every(({ seat }) => !seat)).toBe(true)
      expect(sim.snapshot('p0').objective!.sites.every(({ state }) => state === 'done')).toBe(true)
    }
  })

  it('holds everybody in their seat and keeps them safe', () => {
    const { sim, lecture } = createLecture(3)
    reachStage(sim, lecture, 'cut')
    attend(sim, lecture, 3)
    for (const id of sim.players.keys()) sim.act(id, { type: 'rise' })
    expect([...sim.players.values()].every(({ seat, sheltered }) => seat && sheltered > 0)).toBe(true)
    attend(sim, lecture, 12, () => lecture.stage === 'hunt')
    const watchers = [...sim.players.values()].filter(({ taken }) => !taken)
    expect(watchers).toHaveLength(2)
    for (const { seat, body } of watchers) {
      expect(seat).toBeNull()
      expect(isWalkable(body)).toBe(true)
    }
  })

  it('stops, and counts as watched, when the one he came for is gone', () => {
    const { sim, lecture } = createLecture(3)
    reachStage(sim, lecture, 'cut')
    attend(sim, lecture, 4)
    sim.disconnect(getView(sim).victim!)
    const events = attend(sim, lecture, 1)
    expect(sim.kidnapping.isActive).toBe(false)
    expect(sim.monster.state).not.toBe('attack')
    expect(listOutcomes(events)).toEqual(['completed'])
  })
})

describe('the end', () => {
  it('is a success when somebody else is still up after the hunt', () => {
    const { sim, lecture } = createLecture(3)
    const before = sim.deposited
    reachStage(sim, lecture, 'hunt')
    const [safe] = sim.standing()
    const events = attend(sim, lecture, 80, () => {
      safe.sheltered = 5
      return sim.objectives.current === null
    })
    expect(listOutcomes(events)).toEqual(['completed'])
    expect(sim.deposited).toBe(before)
    expect(listPossessed(sim)).toEqual([])
  })

  it('is a failure when the hunt takes everybody else', () => {
    const { sim, lecture } = createLecture(3)
    reachStage(sim, lecture, 'hunt')
    for (const player of sim.standing()) sim.capture(player)
    expect(listOutcomes(attend(sim, lecture, 1))).toEqual(['failed'])
    expect(sim.phase).toBe('playing')
  })

  it('leaves nothing behind when the night is started again in the middle', () => {
    for (const stage of ['watch', 'cut', 'hunt'] as const) {
      const { sim, lecture } = createLecture(2)
      reachStage(sim, lecture, stage)
      attend(sim, lecture, 5)
      sim.startNight(4)
      expect(sim.hasTruce).toBe(false)
      expect([...sim.players.values()].every(({ seat, taken }) => !seat && !taken)).toBe(true)
      expect(sim.monster.state).toBe('absent')
    }
  })

  it('gives up its seats when the bottles are all returned', () => {
    const { sim, lecture } = createLecture(2)
    reachStage(sim, lecture, 'watch')
    sim.deposited = sim.quota
    expect(listOutcomes(attend(sim, lecture, 0.5))).toEqual(['lapsed'])
    sim.act('p0', { type: 'rise' })
    expect(sim.players.get('p0')!.seat).toBeNull()
  })
})

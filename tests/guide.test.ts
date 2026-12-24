import { describe, expect, it } from 'vitest'
import { EXIT, MACHINE, NEST, START, doors } from '../shared/building.ts'
import { lockers } from '../shared/furniture.ts'
import { BAG_SIZE, BREAKER, PLAYER_RADIUS, SPEED, itemSpots } from '../shared/rules.ts'
import { Simulation } from '../shared/simulation.ts'
import { type PlayerView, type SiteView, type Snapshot, finaleStages } from '../shared/state.ts'
import { type Body, World } from '../shared/world.ts'
import { type Goal, findGuide, goalsFor, turnTowards } from '../src/game/guide.ts'

function firstNight(name = 'a') {
  const sim = new Simulation(3)
  sim.addPlayer(name, name)
  sim.startNight(1)
  const snapshot = sim.snapshot(name)
  return { snapshot, self: snapshot.players[0], items: sim.worldState().items }
}

function firstGoal(change: Partial<Snapshot>, own: Partial<PlayerView> = {}) {
  const { snapshot, self, items } = firstNight()
  return goalsFor({ ...snapshot, ...change }, { ...self, ...own }, items)[0]
}

const { quota } = firstNight().snapshot
const chasing = { ...firstNight().snapshot.monster, state: 'chase' as const, target: 'a' }
const site: SiteView = { ...START, id: 1, kind: 'switch', room: '', yaw: 0, state: 'idle', progress: 0, latch: 0, assigned: null, holder: null }
const objective = { id: 1, kind: 'switches', stage: 'split', left: 60, limit: 60, progress: 0, latching: false, named: null, code: null, sites: [site] } as unknown as Snapshot['objective']

describe('the next goal', () => {
  it('sends an empty-handed player to bottles', () => expect(firstGoal({})?.kind).toBe('collect'))
  it('sends a full bag to the machine', () => expect(firstGoal({}, { bag: Array(BAG_SIZE).fill('can') })).toEqual({ kind: 'deposit', places: [MACHINE] }))
  it('sends the bottles that fill the quota to the machine', () => expect(firstGoal({ deposited: quota - 1 }, { bag: ['can'] })?.kind).toBe('deposit'))
  it('keeps collecting while the bag has room and the quota is far away', () => expect(firstGoal({}, { bag: ['can'] })?.kind).toBe('collect'))
  it('sends everyone home when the entrance opens', () => expect(firstGoal({ exitOpen: true })).toEqual({ kind: 'leave', places: [EXIT] }))
  it('puts the power before bottles', () => expect(firstGoal({ powered: false })).toEqual({ kind: 'power', places: [BREAKER] }))
  it('puts hiding before everything', () => expect(firstGoal({ exitOpen: true, monster: chasing })?.kind).toBe('hide'))
  it('never sends anyone past him to hide', () => {
    const { self } = firstNight()
    const gap = (from: Body, to: Body) => Math.hypot(from.x - to.x, from.z - to.z)
    const [nearest] = lockers.filter(({ floor }) => floor === self.floor).sort((a, b) => gap(self, a) - gap(self, b))
    const between = { ...chasing, floor: self.floor, x: (self.x + 2 * nearest.x) / 3, z: (self.z + 2 * nearest.z) / 3 }
    const { kind, places } = firstGoal({ monster: between })
    expect(kind).toBe('hide')
    expect(places.length).toBeGreaterThan(0)
    expect(places).not.toContain(nearest)
  })
  it('leaves the others alone when he hunts somebody else', () => expect(firstGoal({ monster: { ...chasing, target: 'b' } })?.kind).toBe('collect'))
  it('carries the last bottle west', () => expect(firstGoal({ deposited: quota }, { bag: ['last'] })).toEqual({ kind: 'last', places: [NEST] }))
  it('points at the sites that still need somebody', () => expect(firstGoal({ objective })).toEqual({ kind: 'objective', places: [site] }))
  it('stays silent about sites that somebody else holds', () => expect(firstGoal({ objective: { ...objective!, sites: [{ ...site, holder: 'b' }] } })).toBeUndefined())
  it('sends the lights at him, even while he chases', () => {
    const finale = { foe: 'pantemannen' as const, stage: finaleStages.pantemannen.indexOf('light'), stages: 4, progress: 0, vulnerable: true }
    expect(firstGoal({ finale, powered: false, monster: chasing })).toEqual({ kind: 'stage', places: [chasing] })
  })
})

describe('the way', () => {
  const to = (place: Goal['places'][number]) => findGuide(START, [{ kind: 'collect', places: [place] }], new World())

  it('leads to the canteen by a real walk', () => {
    const guide = to(MACHINE)!
    expect(guide.distance).toBeGreaterThan(Math.hypot(MACHINE.x - START.x, MACHINE.z - START.z) - 1)
    expect(Math.hypot(guide.ahead.x - START.x, guide.ahead.z - START.z)).toBeLessThan(6)
    expect(guide.room).not.toBe('')
  })

  it('brings a player who only follows the arrow to both floors and back down', () => {
    const world = new World()
    world.doorOpen.fill(true)
    const upstairs = itemSpots.filter(({ floor }) => floor === 1)
    const step = SPEED.walk / 60
    let body: Body = START
    for (const place of [MACHINE, upstairs[0], BREAKER, upstairs[upstairs.length - 1], EXIT]) {
      const wayTo = () => findGuide(body, [{ kind: 'collect', places: [place] }], world)!
      let frames = (wayTo().distance / step) * 1.6
      for (let way = wayTo(); way.distance > 1.6 && frames > 0; way = wayTo()) {
        const heading = Math.atan2(way.ahead.x - body.x, way.ahead.z - body.z)
        for (let i = 0; i < 12; i++, frames--) body = world.move(body, Math.sin(heading) * step, Math.cos(heading) * step, PLAYER_RADIUS)
      }
      expect(wayTo().distance).toBeLessThanOrEqual(1.6)
    }
  })

  it('moves on to the next goal when every way is locked', () => {
    const world = new World()
    doors.forEach((_, door) => (world.doorLocked[door] = true))
    const guide = findGuide(START, [{ kind: 'last', places: [NEST] }, { kind: 'leave', places: [EXIT] }], world)
    expect(guide?.kind).toBe('leave')
  })

  it('turns the arrow right for something on the right', () => {
    expect(turnTowards({ floor: 0, x: 0, z: 0 }, 0, { floor: 0, x: -1, z: 0 })).toBeCloseTo(Math.PI / 2)
    expect(turnTowards({ floor: 0, x: 0, z: 0 }, 0, { floor: 0, x: 0, z: 1 })).toBeCloseTo(0)
  })
})

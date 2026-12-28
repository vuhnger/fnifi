import { describe, expect, it } from 'vitest'
import { chooseLocks } from '../../shared/map/breaches.ts'
import { EXIT, MACHINE, MACHINES, NEST, START, doors, isMachineOn, isUnderground } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { wrapAngle } from '../../shared/common/math.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { findPath } from '../../shared/map/nav.ts'
import { BAG_SIZE, BREAKER, PLAYER_RADIUS, SPEED, isTowerSpot, itemSpots } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { type PlayerView, type SiteView, type Snapshot, finaleStages } from '../../shared/game/state.ts'
import { UNDERGROUND } from '../../shared/map/underground.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { TUB_KEY } from '../../shared/objects/exitKey.ts'
import { OFFICE_DOORSTEP } from '../../shared/objects/studentOffice.ts'
import { type Goal, findGuide, followPath, listGoals, turnTowards } from '../../src/game/player/guide.ts'

function firstNight(name = 'a') {
  const sim = new Simulation(3)
  sim.addPlayer(name, name)
  sim.startNight(1)
  sim.layBottles()
  const snapshot = sim.snapshot(name)
  return { snapshot, self: snapshot.players[0], items: sim.worldState().items }
}

function firstGoal(change: Partial<Snapshot>, own: Partial<PlayerView> = {}) {
  const { snapshot, self, items } = firstNight()
  return listGoals({ ...snapshot, ...change }, { ...self, ...own }, items)[0]
}

const { quota } = firstNight().snapshot
const chasing = { ...firstNight().snapshot.monster, state: 'chase' as const, target: 'a' }
const site: SiteView = { ...START, id: 1, kind: 'switch', room: '', yaw: 0, state: 'idle', progress: 0, assigned: null, holder: null }
const objective = { id: 1, kind: 'switches', left: 60, limit: 60, progress: 0, named: null, code: null, sites: [site] } as unknown as Snapshot['objective']

const measureGap = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.hypot(from.x - to.x, from.z - to.z)

function walkToNearest(world: World, start: Body, places: Goal['places'], sway = 0) {
  const goals: Goal[] = [{ kind: 'collect', places }]
  const step = SPEED.walk / 60
  let body = start
  let guide = findGuide(body, goals, world)!
  let heading = turnTowards(body, 0, guide.ahead)
  let sharpestTurn = 0
  let flips = 0
  let swings = 0
  let last = { turn: 0, frame: 0 }
  const chosen = new Set([JSON.stringify(guide.place)])
  for (let frame = 1; frame < 60 * 200 && (body.floor !== guide.place.floor || measureGap(body, guide.place) >= 1.2); frame++) {
    guide = frame % 60 === 0 ? findGuide(body, goals, world, guide)! : { ...guide, ...followPath(body, guide.path) }
    chosen.add(JSON.stringify(guide.place))
    const next = turnTowards(body, 0, guide.ahead)
    const turn = wrapAngle(next - heading)
    sharpestTurn = Math.max(sharpestTurn, Math.abs(turn))
    if (Math.abs(turn) > Math.PI / 4) {
      flips++
      if (turn * last.turn < 0 && frame - last.frame < 30) swings++
      last = { turn, frame }
    }
    heading = next
    const course = Math.sin(frame / 30) * sway - heading
    body = world.move(body, Math.sin(course) * step, Math.cos(course) * step, PLAYER_RADIUS)
  }
  return { body, place: guide.place, chosen, sharpestTurn, flips, swings }
}

describe('the next goal', () => {
  it('sends an empty-handed player to bottles', () => expect(firstGoal({})?.kind).toBe('collect'))
  it('sends a full bag to the machines its bottles belong in', () => expect(firstGoal({}, { bag: Array(BAG_SIZE).fill('can'), deliveries: [1, 1, 3, 3, 3, 3] })).toEqual({ kind: 'deposit', places: [1, 1, 3, 3, 3, 3].map((machine) => MACHINES[machine]) }))
  it('sends the bottles that fill the quota to the machine', () => expect(firstGoal({ deposited: quota - 1 }, { bag: ['can'], deliveries: [1] })?.kind).toBe('deposit'))
  it.each([1, 4, 7])('sends a sack to whichever machine works and is nearest on night %i', (night) => expect(firstGoal({ night }, { bag: ['sack', 'can'], deliveries: [1] })).toEqual({ kind: 'deposit', places: MACHINES.filter((machine) => isMachineOn(night, machine)) }))
  it('leaves the sack to be found by ear', () => {
    const { snapshot, self, items } = firstNight()
    const sack = { id: 999, kind: 'sack' as const, floor: UNDERGROUND, x: 20, y: 0, z: 10, note: 0, machine: null }
    expect(listGoals(snapshot, { ...self, floor: UNDERGROUND, x: 30, z: 10 }, [...items, sack]).flatMap(({ places }) => places)).not.toContain(sack)
  })
  it('leads to the key, then to the entrance, and everybody else to meet it there', () => {
    const { snapshot, self, items } = firstNight()
    const key = { id: 999, kind: 'key' as const, ...TUB_KEY, note: 0, machine: null }
    const done = { ...snapshot, night: 5, deposited: snapshot.quota }
    expect(listGoals(done, { ...self, bag: ['can'], deliveries: [0] }, [...items, key])[0]).toEqual({ kind: 'key', places: [key] })
    const carrier = { ...self, id: 'z', bag: ['key' as const] }
    expect(listGoals(done, carrier, items)[0]).toEqual({ kind: 'unlock', places: [EXIT] })
    expect(listGoals({ ...done, players: [self, carrier] }, self, items)[0]).toEqual({ kind: 'meet', places: [EXIT] })
  })
  it('keeps collecting while the bag has room and the quota is far away', () => expect(firstGoal({}, { bag: ['can'] })?.kind).toBe('collect'))
  it('sends everyone home when the entrance opens', () => expect(firstGoal({ exitOpen: true })).toEqual({ kind: 'leave', places: [EXIT] }))
  it('puts the power before bottles', () => expect(firstGoal({ powered: false })).toEqual({ kind: 'power', places: [BREAKER] }))
  it('sends the one with the access card to the office on the third floor', () => {
    expect(firstGoal({}, { bag: ['card'] })).toEqual({ kind: 'office', places: [OFFICE_DOORSTEP] })
  })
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
  it('sends the one the drone is after away from it, and nobody else', () => {
    const drone = { ...START, yaw: 0, speed: 6, state: 'hunt' as const, target: 'a' }
    expect(firstGoal({ drone })?.kind).toBe('evade')
    expect(firstGoal({ drone: { ...drone, target: 'b' } })?.kind).toBe('collect')
  })
  it('leaves the others alone when he hunts somebody else', () => expect(firstGoal({ monster: { ...chasing, target: 'b' } })?.kind).toBe('collect'))
  it('carries the last bottle west', () => expect(firstGoal({ deposited: quota }, { bag: ['last'] })).toEqual({ kind: 'last', places: [NEST] }))
  it('points at the sites that still need somebody', () => expect(firstGoal({ objective })).toEqual({ kind: 'objective', places: [site] }))
  it('points at the place a player was given before a nearer one that is free', () => {
    const own = { ...site, id: 2, x: site.x + 30, assigned: 'a' }
    expect(firstGoal({ objective: { ...objective!, sites: [site, own] } })).toEqual({ kind: 'objective', places: [own] })
  })
  it('stays silent about sites that somebody else holds', () => expect(firstGoal({ objective: { ...objective!, sites: [{ ...site, holder: 'b' }] } })).toBeUndefined())
  it('sends the lights at him, even while he chases, and nowhere while he is gone', () => {
    const finale = { foe: 'pantemannen' as const, stage: finaleStages.pantemannen.indexOf('light'), stages: 4, progress: 0, vulnerable: true, scene: null }
    expect(firstGoal({ finale, powered: false, monster: chasing })).toEqual({ kind: 'stage', places: [chasing] })
    expect(firstGoal({ finale, powered: false, monster: { ...chasing, state: 'absent' } })).toBeUndefined()
  })
})

describe('the way', () => {
  const to = (place: Goal['places'][number]) => findGuide(START, [{ kind: 'collect', places: [place] }], new World())

  it('never takes the floor below as a short cut', () => {
    const west = { floor: -1, x: -4, z: 6.4 }
    const pub = { floor: -1, x: 109.5, z: -3.5 }
    const guide = findGuide(west, [{ kind: 'collect', places: [pub] }], new World())!
    expect(guide.path.length).toBeGreaterThan(0)
    expect(guide.path.filter(isUnderground)).toEqual([])
    const down = findGuide(west, [{ kind: 'collect', places: [{ floor: UNDERGROUND, x: 20, z: 10 }] }], new World())!
    expect(down.path.some(isUnderground)).toBe(true)
  })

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
      const findWay = () => findGuide(body, [{ kind: 'collect', places: [place] }], world)!
      let frames = (findWay().distance / step) * 1.6
      for (let way = findWay(); way.distance > 1.6 && frames > 0; way = findWay()) {
        const heading = Math.atan2(way.ahead.x - body.x, way.ahead.z - body.z)
        for (let i = 0; i < 12; i++, frames--) body = world.move(body, Math.sin(heading) * step, Math.cos(heading) * step, PLAYER_RADIUS)
      }
      expect(findWay().distance).toBeLessThanOrEqual(1.6)
    }
  })

  const starts = [START, itemSpots.find(({ floor }) => floor === 1)!]
  it.each(starts.flatMap((start) => [1, 3, 7].map((night) => ({ start, night }))))('never turns back while a player walks towards the nearest of many bottles on night $night', ({ start, night }) => {
    const world = new World()
    const locked = chooseLocks(night, night)
    world.sync({ doors: locked.map((isLocked) => !isLocked), locked, shutters: [] })
    let body: Body = start
    let left = itemSpots.filter((spot) => measureGap(start, spot) > 12)
    for (let collected = 0; collected < 5; collected++) {
      const walk = walkToNearest(world, body, left)
      expect(walk.chosen.size).toBe(1)
      expect(walk.sharpestTurn).toBeLessThan(2.2)
      expect(measureGap(walk.body, walk.place)).toBeLessThan(1.2)
      body = walk.body
      left = left.filter((spot) => spot.floor !== walk.place.floor || measureGap(spot, walk.place) > 1)
    }
  })

  it.each([
    ['straight up the stairs', START, { floor: 1, x: 62, z: 10 }, 0],
    ['swaying up the stairs', START, { floor: 1, x: 62, z: 10 }, 0.5],
    ['up the tower', { floor: 0, x: -18, z: -9 }, { floor: 4, x: -23, z: -16 }, 0.3],
    ['down the tower', { floor: 6, x: -18, z: -9 }, { floor: 1, x: -8, z: -19 }, 0.3],
    ['up the spiral stairs', { floor: -1, x: 49, z: 13 }, { floor: 0, x: 49, z: 13 }, 0.6],
  ])('keeps the arrow steady %s', (_, start, place, sway) => {
    const world = new World()
    world.doorOpen.fill(true)
    const walk = walkToNearest(world, start as Body, [place as Body], sway)
    expect(walk.body.floor).toBe(place.floor)
    expect(measureGap(walk.body, place)).toBeLessThan(1.2)
    expect(walk.flips).toBeLessThan(3)
  })

  it.each(MACHINES.filter(isTowerSpot).flatMap(({ floor, x, z }) => [0, 0.3, 0.6].map((sway) => ({ floor, sway, machine: { floor, x: x + 1, z } }))))('never swings back on the way to the machine on tower floor $floor, swaying $sway', ({ sway, machine }) => {
    const world = new World()
    world.doorOpen.fill(true)
    const entrance = { floor: 0, x: -18, z: -9 } as const
    for (const [start, place] of [[entrance, machine], [machine, entrance]] as const) {
      const walk = walkToNearest(world, start, [place], sway)
      expect(measureGap(walk.body, place)).toBeLessThan(1.2)
      expect(walk.swings).toBe(0)
    }
  })

  it('moves on to the next goal when every way is locked', () => {
    const world = new World()
    doors.forEach((_, door) => (world.doorLocked[door] = true))
    const guide = findGuide(START, [{ kind: 'last', places: [NEST] }, { kind: 'leave', places: [EXIT] }], world)
    expect(guide?.kind).toBe('leave')
  })

  it('points steadily through a doorway while the player wanders sideways', () => {
    const path = findPath(START, MACHINE) ?? []
    const turns = path.slice(0, -12).flatMap((cell) => [-0.35, 0.35].map((aside) => {
      const from = { ...cell, x: cell.x + aside }
      return isWalkable(from) ? turnTowards(from, 0, followPath(from, path).ahead) : null
    }))
    const steps = turns.flatMap((turn, i) => (i > 0 && turn !== null && turns[i - 1] !== null ? [Math.abs(wrapAngle(turn - turns[i - 1]!))] : []))
    expect(steps.length).toBeGreaterThan(50)
    expect(steps.filter((step) => step > Math.PI / 3).length / steps.length).toBeLessThan(0.05)
  })

  it('turns the arrow right for something on the right', () => {
    expect(turnTowards({ floor: 0, x: 0, z: 0 }, 0, { floor: 0, x: -1, z: 0 })).toBeCloseTo(Math.PI / 2)
    expect(turnTowards({ floor: 0, x: 0, z: 0 }, 0, { floor: 0, x: 0, z: 1 })).toBeCloseTo(0)
  })
})

import { expect, it } from 'vitest'
import { doors, roomAt } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { PLAYER_RADIUS, SPEED } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { Compass } from '../../src/game/player/compass.ts'

const FRAME = 1 / 30
const SECONDS = 12
const REACH = 1.6
const AWAY = 2.5

const sim = new Simulation(3)
sim.addPlayer('a', 'a')
sim.startNight(1)
const { snapshot: imagine, self, item } = (() => {
  sim.layBottles()
  const snapshot = sim.snapshot('a')
  return { snapshot: () => snapshot, self: snapshot.players[0]!, item: sim.worldState().items.find(({ kind }) => kind === 'can' || kind === 'bottle')! }
})()

const gap = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.z - b.z)

function follow(world: World, start: Body, place: Body) {
  const compass = new Compass()
  const items = [{ ...item, ...place }]
  let body = start
  for (let time = 0; time < SECONDS && gap(body, place) > REACH; time += FRAME) {
    compass.update(FRAME, true, { body, height: 0, world, self: { ...self, ...body }, items, imagine })
    body = world.move(body, Math.sin(-compass.arrow) * SPEED.walk * FRAME, Math.cos(-compass.arrow) * SPEED.walk * FRAME, PLAYER_RADIUS)
  }
  return body
}

const jambs = doors.filter(({ floor, kind }) => floor >= 0 && kind !== 'lift').flatMap(({ id, floor, x, z, width, alongX, rooms }) =>
  [-1, 1].flatMap((side) => [-1, 1].map((facing) => {
    const at = (along: number, across: number): Body => ({ floor, x: x + (alongX ? along : across), z: z + (alongX ? across : along) })
    return { id, rooms, start: at(side * (width / 2 + 0.35), -facing * 0.75), press: at(side * (width / 2 + 0.35), 0), place: at(0, facing * AWAY) }
  })))

it('leads past every doorpost a player stands pressed against', () => {
  const world = new World()
  world.doorOpen.fill(true)
  const tried = jambs.filter(({ rooms, start, place }) => isWalkable(place) && [start, place].every(({ floor, x, z }) => rooms.includes(roomAt(floor, x, z)?.id ?? '')))
  const stuck = tried.flatMap(({ id, start, press, place }) => {
    const pressed = world.move(start, press.x - start.x, press.z - start.z, PLAYER_RADIUS)
    const end = follow(world, pressed, place)
    return gap(end, place) > REACH ? [{ id, pressed, end, place }] : []
  })
  expect(tried.length).toBeGreaterThan(100)
  expect(stuck).toEqual([])
})

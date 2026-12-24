import { describe, expect, it } from 'vitest'
import { START, roomAt } from '../../shared/map/building.ts'
import { bearing, distance } from '../../shared/common/math.ts'
import type { OddityEvent, OddityPlayer } from '../../shared/oddities/oddity.ts'
import { PENGUIN_COUNT, PUB_DOOR, Penguins, isHuddled, penguinPlaces } from '../../shared/oddities/penguins.ts'
import { pubSpots } from '../../shared/map/pub.ts'
import { PENGUINS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { type Body, World } from '../../shared/map/world.ts'

const STEP = 0.05
const MIDDLE = { floor: -1, x: 111.8, z: -3.4 } as const
const NORTH = Math.PI
const SOUTH = 0
const guest = (id: string, yaw: number, body: Body = MIDDLE): OddityPlayer => ({ ...body, id, yaw, light: false })
const upstairs = guest('cy', NORTH, START)
const FAR: Body = { floor: -1, x: 60, z: 15 }

function openPub() {
  const events: OddityEvent[] = []
  const penguins = new Penguins(5, new World(), (event) => events.push(event))
  const pass = (seconds: number, players: OddityPlayer[], monster: Body | null = null) => {
    for (let time = 0; time < seconds; time += STEP) penguins.update(STEP, players, monster)
    return penguins.view()
  }
  return { events, pass, view: () => penguins.view() }
}

describe('the penguins in Escape', () => {
  it('have places inside the pub that never cover a bottle', () => {
    for (const { x, y, z } of penguinPlaces) {
      expect(roomAt(-1, x, z)?.id).toBe('escape')
      for (const spot of pubSpots) if (Math.abs(spot.y - y) < 0.3) expect(distance(spot, { x, z }), JSON.stringify({ x, z })).toBeGreaterThan(0.3)
    }
  })

  it('stand apart in odd places and stay there until somebody has seen them', () => {
    const { events, pass, view } = openPub()
    const before = view()
    expect(before.places).toHaveLength(PENGUIN_COUNT)
    expect(new Set(before.places).size).toBe(PENGUIN_COUNT)
    expect(before.places.some(isHuddled)).toBe(false)
    expect(pass(60, [upstairs])).toEqual(before)
    expect(events).toEqual([])
  })

  it('all watch the same player and never move while they are seen', () => {
    const { pass } = openPub()
    const crowd = [guest('ada', NORTH), guest('bo', SOUTH, { floor: -1, x: 111, z: -12.9 }), guest('cy', NORTH, { floor: -1, x: 116, z: -3 }), guest('di', -Math.PI / 2, { floor: -1, x: 117, z: -7 }), guest('ed', NORTH, { floor: -1, x: 105.4, z: -3 })]
    const before = pass(1, crowd)
    expect(before.watching).toBe('ada')
    expect(pass(30, crowd)).toEqual(before)
  })

  it('are somewhere else once a player has looked away, and can be heard moving', () => {
    const { events, pass } = openPub()
    const seen = pass(1, [guest('ada', NORTH)]).places
    const moved = pass(PENGUINS.unseen + 1, [guest('ada', SOUTH)]).places
    expect(moved).not.toEqual(seen)
    expect(new Set(moved).size).toBe(PENGUIN_COUNT)
    expect(events.filter(({ cue }) => cue === 'penguin-step').length).toBe(moved.filter((place, index) => place !== seen[index]).length)
    for (const place of moved.filter((candidate) => !seen.includes(candidate))) expect(distance(penguinPlaces[place], MIDDLE)).toBeGreaterThan(PENGUINS.space)
  })

  it('huddle in silence and face the door while the monster is near, and spread out again afterwards', () => {
    const { events, pass } = openPub()
    const near = { floor: -1, x: PUB_DOOR.x, z: PUB_DOOR.z + 6 } as const
    const huddled = pass(PENGUINS.unseen + 1, [guest('ada', SOUTH)], near)
    expect(huddled.isAlarmed).toBe(true)
    expect(huddled.places.every(isHuddled)).toBe(true)
    for (const place of huddled.places) expect(penguinPlaces[place].yaw).toBeCloseTo(bearing(penguinPlaces[place], PUB_DOOR))
    pass(PENGUINS.call[1] * 2, [guest('ada', SOUTH)], near)
    expect(events).toEqual([])
    const calm = pass(PENGUINS.calm + PENGUINS.unseen + 1, [guest('ada', SOUTH)], FAR)
    expect(calm.isAlarmed).toBe(false)
    expect(calm.places.some(isHuddled)).toBe(false)
  })

  it('call now and then while a calm guest is there', () => {
    const { events, pass } = openPub()
    pass(PENGUINS.call[1] + 1, [guest('ada', NORTH)])
    expect(events.some(({ cue, kind }) => cue === 'penguin-call' && kind === 'penguins')).toBe(true)
  })

  it('are the same for everybody and only there during the night', () => {
    const sim = new Simulation(5)
    for (const name of ['ada', 'bo']) sim.addPlayer(name, name)
    expect(sim.snapshot('ada').penguins).toBeNull()
    sim.startNight(1)
    sim.update(STEP)
    expect(sim.snapshot('ada').penguins?.places).toHaveLength(PENGUIN_COUNT)
    expect(sim.snapshot('bo').penguins).toEqual(sim.snapshot('ada').penguins)
  })
})

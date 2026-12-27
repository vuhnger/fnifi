import { MathUtils } from 'three'
import { describe, expect, it } from 'vitest'
import type { OddityEvent, OddityPlayer } from '../../shared/oddities/oddity.ts'
import { EAST, NORTH, WEST, distance } from '../../shared/common/math.ts'
import { Pond, pondSpots } from '../../shared/oddities/pond.ts'
import { EYE_STANDING, POND } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { World } from '../../shared/map/world.ts'
import { WATER_LEVEL, site } from '../../src/render/map/outside/site.ts'

const { lerp } = MathUtils
const STEP = 0.05
const SOUTH = 0
const WINDOW = { floor: 0, x: 130, z: 4 } as const
const GLASS_VIEW = 3
const STEPS = { floor: -1, x: 117.3, z: -6.6 } as const
const places = [
  { place: 'the canteen', window: WINDOW, spots: [0, 1, 2, 3], toward: NORTH, away: SOUTH },
  { place: 'Escape', window: STEPS, spots: [0, 1, 4, 5], toward: EAST, away: WEST },
]
const guest = (id: string, yaw: number, x: number = WINDOW.x): OddityPlayer => ({ ...WINDOW, x, id, yaw, light: false })

function openPond() {
  const events: OddityEvent[] = []
  const pond = new Pond(5, new World(), (event) => events.push(event))
  const pass = (seconds: number, ...players: OddityPlayer[]) => {
    for (let time = 0; time < seconds; time += STEP) pond.update(STEP, players)
    return pond.view()
  }
  const awaitRise = (visitor = guest('ada', SOUTH)) => {
    for (let time = 0; time < POND.wait[1] && !pond.view(); time += STEP) pass(STEP, visitor)
    return pond.view()
  }
  return { events, pass, awaitRise }
}

const isInWater = (x: number, z: number) =>
  site.water.reduce((isInside, [ax, az], index) => {
    const [bx, bz] = site.water[(index + 1) % site.water.length]
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !isInside : isInside
  }, false)

describe('the pond outside the canteen and Escape', () => {
  it('has all its places in the water', () => {
    expect(pondSpots.every(({ x, z }) => isInWater(x, z))).toBe(true)
  })

  it.each(places[0].spots)('shows place %i above the bank to a player by the canteen window', (spot) => {
    const { x, z } = pondSpots[spot]
    const bank = Array.from({ length: 200 }, (_, index) => index / 200).filter((share) => !isInWater(lerp(WINDOW.x, x, share), lerp(GLASS_VIEW, z, share)))
    expect(lerp(EYE_STANDING, WATER_LEVEL, Math.max(...bank))).toBeGreaterThan(0)
  })

  it.each(places)('comes nearer and nearer to the glass of $place', ({ window, spots }) => {
    const reach = spots.map((spot) => distance(pondSpots[spot], window))
    expect(reach).toEqual(reach.toSorted((a, b) => b - a))
  })

  it('stays empty until somebody is near with their back to it, and then makes a sound', () => {
    const { events, pass } = openPond()
    expect(pass(200)).toBeNull()
    expect(pass(5, { ...guest('ada', SOUTH), x: 20 })).toBeNull()
    expect(pass(5, guest('ada', NORTH))).toBeNull()
    expect(pass(1, guest('ada', SOUTH))).toEqual({ spot: 0, watching: null })
    expect(events).toEqual([{ type: 'oddity', kind: 'pond', cue: 'pond-rise', floor: 0, ...pondSpots[0] }])
  })

  it('stares at whoever looks out and never moves while it is seen', () => {
    const { pass, awaitRise } = openPond()
    awaitRise()
    pass(1, guest('ada', NORTH))
    for (let i = 0; i < 20; i++) expect(pass(5, guest('ada', SOUTH), guest('bo', NORTH, 126))).toEqual({ spot: 0, watching: 'bo' })
  })

  it.each(places)('is nearer $place the next time, and gone after the nearest place', ({ window, spots, toward, away }) => {
    const { events, pass, awaitRise } = openPond()
    const visitor = (yaw: number): OddityPlayer => ({ ...window, id: 'ada', yaw, light: false })
    let view = awaitRise(visitor(away))
    for (const spot of spots) {
      expect(view).toEqual({ spot, watching: null })
      expect(pass(2, visitor(toward))).toEqual({ spot, watching: 'ada' })
      view = pass(POND.unseen + 0.5, visitor(away))
    }
    expect(view).toBeNull()
    expect(events).toHaveLength(spots.length)
  })

  it('goes under when nobody ever looks', () => {
    const { pass, awaitRise } = openPond()
    expect(awaitRise()).not.toBeNull()
    expect(pass(POND.patience + 1, guest('ada', SOUTH))).toBeNull()
  })

  it('is the same for everybody and only there during the night', () => {
    const sim = new Simulation(5)
    for (const name of ['ada', 'bo']) sim.addPlayer(name, name)
    expect(sim.snapshot('ada').pond).toBeNull()
    sim.startNight(1)
    sim.monster.arrive = () => undefined
    Object.assign(sim.players.get('ada')!.body, WINDOW)
    sim.players.get('ada')!.yaw = SOUTH
    for (let time = 0; time < POND.wait[1] + 1 && !sim.snapshot().pond; time += STEP) sim.update(STEP)
    expect(sim.snapshot('ada').pond).toEqual({ spot: 0, watching: null })
    expect(sim.snapshot('bo').pond).toEqual(sim.snapshot('ada').pond)
  })
})

import { describe, expect, it } from 'vitest'
import { Simulation } from '../../shared/game/simulation.ts'
import type { DroneView, MonsterView, PossessionView, SurgeonView } from '../../shared/game/state.ts'
import { DRAINED_LOOK } from '../../shared/player/look.ts'
import { World } from '../../shared/map/world.ts'
import { easeTension, huntersOf, occlusionOf, senseInvigilator, sensePossessed, senseSurgeon, senseThreat, unease, worstOf } from '../../src/game/fear/threat.ts'

const idle = new Simulation(1).snapshot('a').monster
const eye = { x: 75, y: 1.62, z: 15.4 }
const east = { x: 1, y: 0, z: 0 }
const west = { x: -1, y: 0, z: 0 }

function sense(change: Partial<MonsterView>, facing = east) {
  const monster = { ...idle, state: 'patrol' as const, floor: 0 as const, x: 80, z: 15.4, ...change }
  return senseThreat({ monster, surgeon: null, drone: null }, 'a', 0, eye, facing, new World())
}

function settle(tension: number, threat: ReturnType<typeof sense>) {
  for (let i = 0; i < 3000; i++) tension = easeTension(tension, threat, 1 / 60)
  return tension
}

describe('the threat', () => {
  it('is far away and unseen while he is absent', () => {
    expect(sense({ state: 'absent' })).toMatchObject({ isPresent: false, isSeen: false, distance: 99 })
  })

  it('is seen only when the player faces him', () => {
    expect(sense({})).toMatchObject({ isVisible: true, isSeen: true, occlusion: 0, distance: 5 })
    expect(sense({}, west)).toMatchObject({ isVisible: true, isSeen: false })
  })

  it('is hidden and further away on another floor', () => {
    expect(sense({ floor: 1 })).toMatchObject({ isVisible: false, isSeen: false, occlusion: 0.85, distance: 19 })
  })

  it('chases only the player he is after', () => {
    expect(sense({ state: 'chase', target: 'a' }).isChasing).toBe(true)
    expect(sense({ state: 'chase', target: 'b' }).isChasing).toBe(false)
  })

  it('is the Surgeon once Pantemannen is gone', () => {
    const surgeon: SurgeonView = { floor: 0, x: 80, z: 15.4, yaw: 0, speed: 0, state: 'hunt', weapon: 'saw', target: 'a' }
    const senseSurgeon = (change: Partial<SurgeonView>) => senseThreat({ monster: idle, surgeon: { ...surgeon, ...change }, drone: null }, 'a', 0, eye, east, new World())
    expect(senseSurgeon({})).toMatchObject({ isPresent: true, isSeen: true, isChasing: true, distance: 5 })
    expect(senseSurgeon({ target: 'b' }).isChasing).toBe(false)
    expect(senseSurgeon({ state: 'stalk' }).isChasing).toBe(false)
  })

  it('is each of them for himself on the night they share', () => {
    const [monster, surgeon] = [{ ...idle, state: 'patrol' as const, floor: 0 as const, x: 95, z: 15.4 }, { floor: 0 as const, x: 80, z: 15.4, yaw: 0, speed: 0, state: 'hunt' as const, weapon: 'saw' as const, target: 'a' }]
    const finale = { foe: 'both' as const, stage: 0, stages: 5, progress: 0, vulnerable: false }
    const sensed = senseSurgeon({ surgeon, finale }, 'a', 0, eye, east, new World())
    expect(sensed).toMatchObject({ isChasing: true, distance: 5 })
    expect(senseThreat({ monster, surgeon, drone: null }, 'a', 0, eye, east, new World())).toMatchObject({ isChasing: false, distance: 20 })
    expect(senseSurgeon({ surgeon, finale: null }, 'a', 0, eye, east, new World())).toBeNull()
    expect(huntersOf({ monster, surgeon, drone: null }, 'a')).toEqual([surgeon])
    expect(huntersOf({ monster: { ...monster, state: 'chase', target: 'a' }, surgeon, drone: null }, 'a')).toHaveLength(2)
    expect(huntersOf({ monster, surgeon, drone: null }, 'b')).toEqual([])
  })

  it('is the drone while it flies, and only its target is hunted', () => {
    const drone: DroneView = { floor: 0, x: 80, z: 15.4, yaw: 0, speed: 6, state: 'hunt', target: 'a' }
    const senseDrone = (target: string) => senseThreat({ monster: idle, surgeon: null, drone: { ...drone, target } }, 'a', 0, eye, east, new World())
    expect(senseDrone('a')).toMatchObject({ isPresent: true, isSeen: true, isChasing: true, distance: 5 })
    expect(senseDrone('b')).toMatchObject({ isPresent: true, isChasing: false })
  })

  it('is a possessed friend while they hunt nearby, but not to the possessed and not before it wakes', () => {
    const sim = new Simulation(1)
    sim.addPlayer('a', 'Ada')
    const { players } = sim.snapshot('a')
    const possession: PossessionView = { floor: 0, x: 80, z: 15.4, yaw: 0, speed: 5, state: 'hunt', name: 'Bboo', look: DRAINED_LOOK, left: 40, grip: 0 }
    const senseIt = (change: Partial<PossessionView>, crowd = players) => sensePossessed({ possession: { ...possession, ...change }, players: crowd }, 'a', 0, eye, east, new World())
    expect(senseIt({})).toMatchObject({ isSeen: true, isChasing: true, distance: 5 })
    expect(senseIt({ state: 'search' })).toMatchObject({ isSeen: true, isChasing: false })
    expect(senseIt({ floor: 1 })).toMatchObject({ isChasing: false })
    expect(senseIt({ state: 'waking' })).toBeNull()
    expect(senseIt({}, [{ ...players[0], taken: 'possessed' }])).toBeNull()
  })

  it('is the Invigilator too, who never chases by sight', () => {
    const invigilator = { floor: 0 as const, x: 80, z: 15.4, yaw: 0, speed: 0, state: 'rush' as const, target: 'a' }
    expect(senseInvigilator({ invigilator }, 0, eye, east, new World())).toMatchObject({ isPresent: true, isSeen: true, isChasing: false, distance: 5 })
    expect(senseInvigilator({ invigilator: null }, 0, eye, east, new World())).toBeNull()
  })

  it('is as bad as the worst of two, even when only one of them is real', () => {
    const far = sense({ x: 95 })
    const chase = sense({ state: 'chase', target: 'a' })
    expect(worstOf(far, chase)).toBe(chase)
    expect(worstOf(chase, far)).toBe(chase)
    expect(worstOf(far, null)).toBe(far)
  })

  it('muffles more through a floor than through a wall', () => {
    expect(occlusionOf({ floor: 0, x: 0, z: 0 }, 1, false)).toBeGreaterThan(occlusionOf({ floor: 0, x: 0, z: 0 }, 0, false))
  })

  it('raises the tension fast and lets it go slowly', () => {
    const chase = sense({ state: 'chase', target: 'a' })
    const gone = sense({ state: 'absent' })
    expect(settle(0, chase)).toBeCloseTo(1)
    expect(settle(1, gone)).toBeCloseTo(0)
    expect(easeTension(0, chase, 0.1)).toBeGreaterThan(1 - easeTension(1, gone, 0.1))
  })
})

describe('unease', () => {
  const figure = { id: 1, player: 'b', floor: -2, x: 20, z: 10, yaw: 0, speed: 0 }

  it('grows with the time below and peaks when somebody runs at you', () => {
    expect(unease(null)).toBe(0)
    const [early, late] = [0, 1].map((dread) => unease({ dread, figures: [{ ...figure, mood: 'creep' }] }))
    expect(early).toBeGreaterThan(0)
    expect(late).toBeGreaterThan(early!)
    expect(late).toBeLessThan(1)
    expect(unease({ dread: 0, figures: [{ ...figure, mood: 'chase' }] })).toBe(1)
  })
})

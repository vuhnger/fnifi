import { describe, expect, it } from 'vitest'
import { type Guide, turnTowards } from '../../src/game/player/guide.ts'
import { isNearGoal, placeOnPlan, warp } from '../../src/ui/hud/floorPlan.ts'
import { isTowerSpot } from '../../shared/game/rules.ts'
import { MACHINES, START } from '../../shared/map/building.ts'
import type { Body } from '../../shared/map/world.ts'
import { describeWay } from '../../src/ui/hud/task.ts'

const body = { floor: 1, x: 40, z: 9 }
const site = { floor: 1, x: 46, z: 17 }
const createGuide = (change: Partial<Guide>): Guide => ({ kind: 'objective', room: 'Smalltalk', distance: 12.3, place: site, path: [], ahead: site, ...change })

describe('floor plan', () => {
  it('shows only when an objective is close and on the same floor', () => {
    const isShown = (change: Partial<Guide>) => isNearGoal({ body, guide: createGuide(change) })
    expect(isShown({})).toBe(true)
    expect(isShown({ distance: 60 })).toBe(false)
    expect(isShown({ place: { ...site, floor: 0 } })).toBe(false)
    expect(isShown({ kind: 'collect' })).toBe(false)
    expect(isNearGoal({ body, guide: null })).toBe(false)
  })

  it('puts a place in the direction the arrow points, whichever way the player looks', () => {
    for (const yaw of [0, 0.7, 2, -2.5]) {
      const { across, down } = placeOnPlan(body, yaw, site)
      const turn = turnTowards(body, yaw, site)
      expect(across).toBeCloseTo(10 * Math.sin(turn))
      expect(down).toBeCloseTo(-10 * Math.cos(turn))
    }
  })

  it('keeps a distant place on the edge', () => {
    const { across, down } = placeOnPlan(body, 0, { x: 400, z: 9 })
    expect(Math.hypot(across, down)).toBeLessThan(14)
  })

  it('is exact on the first night and never off by more than a door on the last', () => {
    const measureOffset = (point: { x: number; z: number }, night: number) => Math.hypot(warp(point, night).x - point.x, warp(point, night).z - point.z)
    const points = Array.from({ length: 60 }, (_, i) => ({ x: i * 2.3 - 20, z: (i * 7) % 19 }))
    expect(points.every((point) => measureOffset(point, 1) === 0)).toBe(true)
    expect(Math.max(...points.map((point) => measureOffset(point, 6)))).toBeLessThan(0.9)
    expect(points.some((point) => measureOffset(point, 3) > 0.1)).toBe(true)
  })
})

describe('the way', () => {
  it('names the room and rounds the distance up', () => expect(describeWay(createGuide({}), body)).toEqual({ room: 'Smalltalk', distance: 13, climb: null }))

  it.each([
    [0, { icon: 'upstairs', text: '1 floor up' }],
    [1, null],
    [2, { icon: 'downstairs', text: '1 floor down' }],
    [-1, { icon: 'upstairs', text: '2 floors up' }],
    [4, { icon: 'downstairs', text: '3 floors down' }],
  ])('counts the stairs from floor %i', (floor, climb) => expect(describeWay(createGuide({}), { ...body, floor }).climb).toEqual(climb))

  it.each(MACHINES.filter(isTowerSpot))('names the master tower and the floor of the machine on floor index $floor until the player stands there', (machine) => {
    const guide = createGuide({ kind: 'deposit', room: 'Maskinhallen', place: machine })
    const describeRoom = (self: Body) => describeWay(guide, self).room
    expect([START, { ...START, floor: machine.floor }, { ...machine, floor: machine.floor + 1 }].map(describeRoom)).toEqual(Array(3).fill(`Master tower, floor ${machine.floor + 1}`))
    expect(describeRoom({ ...machine, z: machine.z + 1 })).toBe('Maskinhallen')
  })
})

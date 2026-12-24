import { describe, expect, it } from 'vitest'
import type { SiteView } from '../../shared/game/state.ts'
import { type Guide, turnTowards } from '../../src/game/player/guide.ts'
import { strings } from '../../src/locales/strings.ts'
import { isNearGoal, placeOnPlan, warp } from '../../src/ui/hud/floorPlan.ts'
import { describeWay } from '../../src/ui/hud/task.ts'

const body = { floor: 1, x: 40, z: 9 }
const site = { floor: 1, x: 46, z: 17 }
const guideTo = (change: Partial<Guide>): Guide => ({ kind: 'objective', room: 'Smalltalk', distance: 12.3, place: site, path: [], ahead: site, ...change })

describe('floor plan', () => {
  it('shows only when an objective is close and on the same floor', () => {
    const isShown = (change: Partial<Guide>) => isNearGoal({ body, guide: guideTo(change) })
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
    const offBy = (point: { x: number; z: number }, night: number) => Math.hypot(warp(point, night).x - point.x, warp(point, night).z - point.z)
    const points = Array.from({ length: 60 }, (_, i) => ({ x: i * 2.3 - 20, z: (i * 7) % 19 }))
    expect(points.every((point) => offBy(point, 1) === 0)).toBe(true)
    expect(Math.max(...points.map((point) => offBy(point, 6)))).toBeLessThan(0.9)
    expect(points.some((point) => offBy(point, 3) > 0.1)).toBe(true)
  })
})

describe('way line', () => {
  const objective = { sites: [{ kind: 'phone', x: site.x, z: site.z } as SiteView] }

  it('names the thing the arrow points to', () => {
    expect(describeWay(guideTo({}), 1, objective)).toBe(`${strings.sites.phone.name}, Smalltalk, 13 m`)
    expect(describeWay(guideTo({}), 0, objective)).toContain('upstairs')
  })

  it('names only the room for a bottle', () => expect(describeWay(guideTo({ kind: 'collect' }), 1, null)).toBe('Smalltalk, 13 m'))
})

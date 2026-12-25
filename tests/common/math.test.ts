import { describe, expect, it } from 'vitest'
import { angleOff, approach, closest, pointAhead, wrapAngle } from '../../shared/common/math.ts'

describe('angles and easing', () => {
  it('wraps an angle to the short way round', () => {
    expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2)
    expect(wrapAngle(-Math.PI * 5.5)).toBeCloseTo(Math.PI / 2)
  })

  it('tells how far off a facing is, whichever side the point is on', () => {
    expect(angleOff({ x: 1, z: 1 }, 0, { x: 2, z: 1 })).toBeCloseTo(Math.PI / 2)
    expect(angleOff({ x: 1, z: 1 }, 0, { x: 0, z: 1 })).toBeCloseTo(Math.PI / 2)
    expect(angleOff({ x: 0, z: 0 }, Math.PI * 1.9, { x: 0, z: 5 })).toBeCloseTo(Math.PI * 0.1)
  })

  it('finds the point ahead of a facing', () => {
    expect(pointAhead({ x: 1, z: 2 }, 0, 3)).toEqual({ x: 1, z: 5 })
    expect(pointAhead({ x: 1, z: 2 }, Math.PI / 2, 3).x).toBeCloseTo(4)
  })

  it('finds the closest, keeps the first of two equally close, and finds nobody among none', () => {
    const [far, first, second] = [{ away: 9 }, { away: 2 }, { away: 2 }]
    expect(closest([far, first, second], ({ away }) => away)).toBe(first)
    expect(closest([far], () => Infinity)).toBe(far)
    expect(closest([], () => 0)).toBeNull()
  })

  it('eases equally far in one long step as in many short ones', () => {
    let value = 0
    for (let i = 0; i < 10; i++) value += (1 - value) * approach(0.01, 5)
    expect(value).toBeCloseTo(approach(0.1, 5))
  })
})

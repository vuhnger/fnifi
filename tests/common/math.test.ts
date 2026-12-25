import { describe, expect, it } from 'vitest'
import { angleOff, approach, wrapAngle } from '../../shared/common/math.ts'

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

  it('eases equally far in one long step as in many short ones', () => {
    let value = 0
    for (let i = 0; i < 10; i++) value += (1 - value) * approach(0.01, 5)
    expect(value).toBeCloseTo(approach(0.1, 5))
  })
})

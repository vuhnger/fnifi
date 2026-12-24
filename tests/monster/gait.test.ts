import { describe, expect, it } from 'vitest'
import { limbs, step } from '../../src/render/characters/gait.ts'

describe('gait', () => {
  it('keeps a planted limb still on the surface while the body moves', () => {
    for (const limb of limbs) {
      for (let travelled = 0; travelled < 4; travelled += 0.01) {
        const now = step(travelled, limb)
        const next = step(travelled + 0.001, limb)
        if (now.lift === 0 && next.lift === 0 && next.along < now.along) expect(next.along + 0.001).toBeCloseTo(now.along, 6)
      }
    }
  })

  it('always leaves at least two limbs holding on', () => {
    for (let travelled = 0; travelled < 4; travelled += 0.01) {
      expect(limbs.filter((limb) => step(travelled, limb).lift === 0).length).toBeGreaterThanOrEqual(2)
    }
  })
})

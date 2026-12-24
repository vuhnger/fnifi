import { describe, expect, it } from 'vitest'
import { FLOOR_HEIGHT, roomAt, spiralCenter, stairs, WALL_THICKNESS } from '../../../shared/map/building.ts'
import { drags, handprints, VICTIM_FLOOR, victims } from '../../../src/render/map/massacre/victims.ts'

describe('the massacre', () => {
  it('leaves nobody outside the archive and the foot of the staircase', () => {
    for (const { x, z } of victims) {
      expect(roomAt(VICTIM_FLOOR, x, z)?.id === 'archive' || roomAt(VICTIM_FLOOR, x, z)?.id === 'spiralLanding', `${x}, ${z}`).toBe(true)
    }
  })

  it('drags somebody to a body at the end of every trail', () => {
    for (const [, to] of drags) expect(victims.some(({ x, z }) => Math.hypot(x - to.x, z - to.z) < 1.5)).toBe(true)
  })

  it('presses the hands on the way down against the inside of the stairwell', () => {
    const stair = stairs.find(({ isSpiral }) => isSpiral)!
    const center = spiralCenter(stair)
    const wall = (stair.rect.x1 - stair.rect.x0 - WALL_THICKNESS) / 2
    const prints = handprints().filter(({ z }) => z < stair.rect.z1)
    expect(prints.length).toBeGreaterThan(4)
    for (const { x, y, z, nx, nz } of prints) {
      expect(Math.max(Math.abs(x - center.x), Math.abs(z - center.z))).toBeCloseTo(wall, 1)
      expect((center.x - x) * nx + (center.z - z) * nz).toBeGreaterThan(0)
      expect(y).toBeGreaterThan(VICTIM_FLOOR * FLOOR_HEIGHT)
    }
  })
})

import { describe, expect, it } from 'vitest'
import { areaAt } from '../../../shared/map/areas.ts'
import { doors } from '../../../shared/map/building.ts'
import { distance } from '../../../shared/common/math.ts'
import { strings } from '../../../src/locales/strings.ts'
import { clipboardSpots } from '../../../src/render/map/areas/clipboardSpots.ts'
import { wallSpots } from '../../../src/render/map/decor/wallSpots.ts'

describe('clipboards', () => {
  it('hang once in every area, on its own side of a wall', () => {
    expect(clipboardSpots.map(({ area }) => area).sort()).toEqual(Object.keys(strings.clipboards).sort())
    for (const { area, floor, x, z, nx, nz } of clipboardSpots) expect(areaAt(floor, x + nx * 0.4, z + nz * 0.4)).toBe(area)
  })

  it('stay clear of doors and posters', () => {
    const posters = wallSpots(0.5, 1.2).filter(({ room }) => room.kind === 'corridor')
    for (const spot of clipboardSpots) {
      const near = [...doors, ...posters.filter(({ nx, nz }) => nx === spot.nx && nz === spot.nz)].filter((other) => other.floor === spot.floor && distance(other, spot) < 0.8)
      expect(near).toEqual([])
    }
  })
})

import { describe, expect, it } from 'vitest'
import { areaAt } from '../../../shared/map/areas.ts'
import { doors } from '../../../shared/map/building.ts'
import { distance } from '../../../shared/common/math.ts'
import { strings } from '../../../src/locales/strings.ts'
import { CLIPBOARD, clipboardSpots } from '../../../src/render/map/areas/clipboardSpots.ts'
import { planReliefs } from '../../../src/render/map/decor/reliefs.ts'
import { DOOR_WIDTH, strayDoorSpots } from '../../../src/render/map/decor/strays.ts'
import { planDisorder } from '../../../src/render/map/disorder/disorder.ts'
import { type WallSpot, wallSpots } from '../../../src/render/map/decor/wallSpots.ts'

type Area = { x: number; y: number; width: number; height: number }

const facing = ({ floor, x, z, nx, nz }: WallSpot) => clipboardSpots.filter((spot) => spot.floor === floor && spot.nx === nx && spot.nz === nz && Math.abs((spot.x - x) * nx + (spot.z - z) * nz) < 0.2)

const covers = (spot: WallSpot, { x, y, width, height }: Area) =>
  facing(spot).some((clipboard) => {
    const along = (clipboard.x - spot.x) * spot.nz - (clipboard.z - spot.z) * spot.nx
    return Math.abs(along - x) < (width + CLIPBOARD.width) / 2 && Math.abs(CLIPBOARD.y - y) < (height + CLIPBOARD.height) / 2
  })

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

  it('stay clear of wrong doors, faces and whatever spreads over the walls', () => {
    const wrongDoors = strayDoorSpots.filter((spot) => covers(spot, { x: 0, y: CLIPBOARD.y, width: DOOR_WIDTH, height: 1 }))
    const reliefs = planReliefs().filter(({ spot, presses }) => presses.some(({ x, y, shape }) => covers(spot, { x, y, width: shape.width, height: shape.tall })))
    const disorder = planDisorder().filter(({ spot }) => facing(spot).length > 0).flatMap(({ spot, nights }) => [...nights.values()].flat().filter(({ shape }) => {
      shape.computeBoundingBox()
      const { min, max } = shape.boundingBox!
      return covers(spot, { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, width: max.x - min.x, height: max.y - min.y })
    }))
    expect([wrongDoors, reliefs, disorder]).toEqual([[], [], []])
  })
})

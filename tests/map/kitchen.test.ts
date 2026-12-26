import { describe, expect, it } from 'vitest'
import { roomAt } from '../../shared/map/building.ts'
import { lockers, props } from '../../shared/map/furniture/furniture.ts'
import { walkableLine } from '../../shared/map/grid.ts'

const isInKitchen = ({ floor, x, z }: { floor: number; x: number; z: number }) => floor === 0 && roomAt(0, x, z)?.id === 'kitchen'

describe('the kitchen', () => {
  it('has places to hide', () => {
    expect(lockers.filter(isInKitchen).length).toBeGreaterThanOrEqual(3)
  })

  it('has room to run all the way round the island', () => {
    const corners = [{ x: 108.7, z: 1.1 }, { x: 117.5, z: 1.1 }, { x: 117.5, z: 4.8 }, { x: 108.7, z: 4.8 }]
    corners.forEach((corner, i) => {
      const next = corners[(i + 1) % corners.length]
      expect(walkableLine(0, corner, next), JSON.stringify([corner, next])).toBe(true)
    })
    const island = props.filter((prop) => prop.model === 'range' && isInKitchen(prop))
    expect(island.length).toBeGreaterThan(0)
    for (const { x, z } of island) expect(x > 108.7 && x < 117.5 && z > 1.1 && z < 4.8).toBe(true)
  })
})

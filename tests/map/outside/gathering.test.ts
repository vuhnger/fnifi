import { describe, expect, it } from 'vitest'
import { roomAt } from '../../../shared/map/building.ts'
import { distance } from '../../../shared/common/math.ts'
import { WORST_NIGHT } from '../../../shared/oddities/distortion.ts'
import { gather } from '../../../src/render/map/outside/gathering.ts'

const nights = Array.from({ length: WORST_NIGHT }, (_, index) => gather(index + 1))

describe('the people in the snow', () => {
  it('stay away on the first night and gather in greater numbers every night after it', () => {
    expect(nights[0]!.spots).toEqual([])
    for (const [index, { people, spots }] of nights.slice(1).entries()) {
      expect(people).toBeGreaterThan(nights[index]!.people)
      expect(spots.length).toBeGreaterThan(people)
    }
  })

  it('never stand inside the building or in each other', () => {
    for (const { spots } of nights) {
      expect(spots.filter(({ x, z }) => roomAt(0, x, z))).toEqual([])
      expect(spots.filter((spot, index) => spots.slice(0, index).some((other) => distance(other, spot) < 0.5))).toEqual([])
    }
  })
})

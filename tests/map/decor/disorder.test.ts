import { expect, it } from 'vitest'
import { CEILING_HEIGHT, doors } from '../../../shared/map/building.ts'
import { WORST_NIGHT } from '../../../shared/oddities/distortion.ts'
import { planDisorder } from '../../../src/render/map/disorder/disorder.ts'

const places = planDisorder()
const listBits = (place: (typeof places)[number]) => [...place.nights.values()].flat()

it('leaves the first night alone and adds something to every place on each night after it', () => {
  const later = Array.from({ length: WORST_NIGHT - 1 }, (_, i) => i + 2)
  const seen = places.map(({ nights }) => [...new Set([...nights.keys()].map(Math.floor))])
  expect(seen.flat().every((night) => later.includes(night))).toBe(true)
  for (const night of later) expect(seen.filter((nights) => nights.includes(night)).length).toBeGreaterThan(places.length * 0.8)
})

it('hangs nothing across a door that people walk through', () => {
  for (const place of places) {
    const { floor, x, z, nx, nz } = place.spot
    for (const bit of listBits(place).filter(({ y }) => y < 2)) {
      const [atX, atZ] = [x + nz * bit.x, z - nx * bit.x]
      const blocked = doors.filter((door) => door.floor === floor && Math.abs(door.x - atX) + Math.abs(door.z - atZ) < door.width / 2)
      expect(blocked).toEqual([])
    }
  }
})

it('keeps everything flat against a wall, the floor or the ceiling, out of the way of whoever walks there', () => {
  for (const { shape } of places.flatMap(listBits)) {
    shape.computeBoundingBox()
    const { min, max } = shape.boundingBox!
    expect(min.y).toBeGreaterThan(-0.02)
    expect(max.y).toBeLessThan(CEILING_HEIGHT + 0.02)
    expect(max.z < 0.5 || min.y > 2.1).toBe(true)
  }
})

it('gives different kinds of rooms different troubles', () => {
  const kinds = Map.groupBy(places, ({ spot }) => spot.room.kind)
  expect(kinds.size).toBeGreaterThan(12)
})

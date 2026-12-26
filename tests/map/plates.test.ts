import { expect, it } from 'vitest'
import { CEILING_HEIGHT, doors, roomAt } from '../../shared/map/building.ts'
import { DOOR_HEIGHT } from '../../shared/map/shapes.ts'
import { PLATE_RATIO, isPassage, labelled, plateSpots } from '../../src/render/map/signs/plateSpots.ts'

const OLD_WIDTH = 0.3
const lifts = new Set(labelled.filter(({ door }) => door.kind === 'lift').map(({ inner }) => inner))

it('hangs a plate at least twice as wide as before by every room, except by the lifts and under the big letters of Smalltalk', () => {
  const signed = new Set(plateSpots.map(({ inner }) => inner))
  expect(labelled.filter(({ inner }) => !signed.has(inner)).map(({ inner }) => inner.id)).toEqual(['smalltalk'])
  for (const { inner, width } of plateSpots) expect(width / OLD_WIDTH).toBeGreaterThan(lifts.has(inner) ? 1.45 : 2)
})

it('keeps every plate on the passage side and between the floor and the ceiling', () => {
  for (const { floor, x, y, z, nx, nz, width } of plateSpots) {
    expect(y + (width * PLATE_RATIO) / 2).toBeLessThan(CEILING_HEIGHT)
    for (const side of [-1, 1]) {
      const reach = (side * width) / 2
      const room = roomAt(floor, x + nx * 0.1 + Math.abs(nz) * reach, z + nz * 0.1 + Math.abs(nx) * reach)
      expect(room && isPassage(room)).toBe(true)
    }
  }
})

it('covers no doorway', () => {
  for (const { floor, x, y, z, nx, nz, width } of plateSpots) {
    if (y - (width * PLATE_RATIO) / 2 > DOOR_HEIGHT) continue
    const covered = doors.filter((door) => door.floor === floor && Math.abs((door.x - x) * nx + (door.z - z) * nz) < 0.2 && Math.abs((door.x - x) * nz) + Math.abs((door.z - z) * nx) < (door.width + width) / 2)
    expect(covered).toEqual([])
  }
})

it('never hangs two plates on top of each other', () => {
  const overlaps = plateSpots.filter((a, index) => plateSpots.slice(index + 1).some((b) =>
    a.floor === b.floor && a.nx === b.nx && a.nz === b.nz && Math.abs(a.y - b.y) < 0.38 && Math.hypot(a.x - b.x, a.z - b.z) < (a.width + b.width) / 2))
  expect(overlaps).toEqual([])
})

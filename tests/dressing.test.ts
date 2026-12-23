import { expect, it } from 'vitest'
import { FLOOR_HEIGHT, doors } from '../shared/building.ts'
import { props } from '../shared/furniture.ts'
import { buildDressing } from '../src/render/dressing.ts'
import { wallSpots } from '../src/render/wallSpots.ts'

const dressing = buildDressing()

it('hangs nothing across a door', () => {
  const blocked = wallSpots(0.27, 2).filter(({ floor, x, z }) => doors.some((door) => door.floor === floor && Math.hypot(door.x - x, door.z - z) < door.width / 2 + 0.3))
  expect(blocked).toEqual([])
})

it('keeps each floor in one mesh per chunk and inside its own storey', () => {
  expect(new Set(dressing.map(({ chunk }) => chunk)).size).toBe(dressing.length)
  for (const { mesh, chunk } of dressing) {
    const base = Number(chunk.split(':')[0]) * FLOOR_HEIGHT
    mesh.geometry.computeBoundingBox()
    const { min, max } = mesh.geometry.boundingBox!
    expect(min.y).toBeGreaterThan(base)
    expect(max.y).toBeLessThanOrEqual(base + 3.21)
  }
})

it('leaves room for the tall furniture along the walls', () => {
  const tall = props.filter((prop) => prop.height > 1)
  for (const { floor, x, z } of wallSpots(0.27, 2)) expect(tall.some((prop) => prop.floor === floor && Math.hypot(prop.x - x, prop.z - z) < 2)).toBe(false)
})

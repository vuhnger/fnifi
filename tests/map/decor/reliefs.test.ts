import { expect, it } from 'vitest'
import { doors } from '../../../shared/map/building.ts'
import { planReliefs } from '../../../src/render/map/decor/reliefs.ts'

const places = planReliefs()

it('presses nobody through a wall when the second night starts and more in every night from there', () => {
  const byNight = Map.groupBy(places, ({ fromNight }) => Math.floor(fromNight))
  expect([...byNight.keys()].sort()).toEqual([2, 3, 4, 5])
  for (const members of byNight.values()) expect(members.length).toBeGreaterThan(8)
})

it('keeps every face and hand on the wall itself, never across a door', () => {
  for (const { spot, presses } of places) for (const { x, y, shape } of presses) {
    const [atX, atZ] = [spot.x + spot.nz * x, spot.z - spot.nx * x]
    const crossed = doors.filter((door) => door.floor === spot.floor && Math.hypot(door.x - atX, door.z - atZ) < (door.width + shape.width) / 2 && y - shape.tall / 2 < 2)
    expect(crossed).toEqual([])
  }
})

it('stays too shallow to walk into', () => {
  for (const { shape } of places.flatMap(({ presses }) => presses)) {
    for (let x = -shape.width / 2; x < shape.width / 2; x += 0.01) for (let y = -shape.tall / 2; y < shape.tall / 2; y += 0.01) expect(shape.height(x, y)).toBeLessThan(0.13)
  }
})

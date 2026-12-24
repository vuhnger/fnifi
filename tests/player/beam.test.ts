import { expect, test } from 'vitest'
import { World } from '../../shared/map/world.ts'
import { beamLength, exposureReach } from '../../src/render/player/beam.ts'

const world = new World()
const eye = { x: 92, y: 1.62, z: 8 }

test('the beam ends at the wall it points at', () => {
  const north = beamLength(world, 0, eye, Math.PI, 0)
  const closer = beamLength(world, 0, { ...eye, z: eye.z - 2 }, Math.PI, 0)
  expect(north - closer).toBeCloseTo(2, 1)
})

test('the beam ends at the floor when the player looks down', () => {
  expect(beamLength(world, 0, eye, Math.PI, -Math.PI / 2)).toBeCloseTo(eye.y, 5)
})

test('a figure up close dims the torch, one across the room dims it less', () => {
  expect(exposureReach(16, 1.5)).toBe(1.5)
  expect(exposureReach(16, 6)).toBe(8)
  expect(exposureReach(5, 6)).toBe(5)
  expect(exposureReach(16, Infinity)).toBe(16)
})

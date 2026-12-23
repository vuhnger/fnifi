import { expect, test } from 'vitest'
import { World } from '../shared/world.ts'
import { beamLength } from '../src/render/beam.ts'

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

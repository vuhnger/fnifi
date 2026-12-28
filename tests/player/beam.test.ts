import { expect, test } from 'vitest'
import { Vector3 } from 'three'
import { SHAFT, SURFACE } from '../../shared/map/pond.ts'
import { World } from '../../shared/map/world.ts'
import { beamLength, beamLengthInWater, exposureReach } from '../../src/render/player/beam.ts'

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

test('the beam ends at the wall under water, and goes on through a doorway', () => {
  const at = new Vector3((SHAFT.x0 + SHAFT.x1) / 2, 200 + 15, (SHAFT.z0 + SHAFT.z1) / 2)
  const wall = beamLengthInWater(at, new Vector3(1, 0, 0))
  expect(Math.abs(wall - (SHAFT.x1 - at.x))).toBeLessThan(1)
  expect(beamLengthInWater(at, new Vector3(0, 0, -1))).toBeGreaterThan(wall + 3)
  expect(beamLengthInWater(at.setY(200 + SURFACE - 3), new Vector3(0, 1, 0))).toBeLessThan(5)
})

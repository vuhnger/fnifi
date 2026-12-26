import * as THREE from 'three'
import { expect, it } from 'vitest'
import { IN_PLACE } from '../../src/render/engine/geometry.ts'
import { thin } from '../../src/render/engine/thin.ts'

const FULL = 32767

it('keeps the shape of a model stored in 16 bits when it is placed more than a metre from its origin', () => {
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Int16Array([0, 0, 0, FULL, 0, 0, 0, FULL, 0]), 3, true)).setIndex([0, 1, 2])
  const placed = thin({ geometry, material: new THREE.Material(), matrix: new THREE.Matrix4().makeScale(1.8, 1.2, 1).setPosition(0.5, 0, -3) }, 0.01)
  const corners = [...placed.geometry.attributes.position.array]
  expect(placed.matrix).toEqual(IN_PLACE)
  expect(placed.geometry.index!.count).toBe(3)
  ;[0.5, 0, -3, 2.3, 0, -3, 0.5, 1.2, -3].forEach((value, index) => expect(corners[index]).toBeCloseTo(value, 3))
})

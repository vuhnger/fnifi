import * as THREE from 'three'
import { expect, test } from 'vitest'
import { createBike } from '../../src/render/characters/bike.ts'

const createBottle = () => new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.05), new THREE.MeshStandardMaterial())

function countTriangles(root: THREE.Object3D) {
  let count = 0
  root.traverseVisible((object) => {
    if (object instanceof THREE.Mesh) count += (object.geometry.index ?? object.geometry.attributes.position).count / 3
  })
  return count
}

test('his bike carries less after a theft and is full again when he has refilled it', () => {
  const bike = createBike(createBottle)
  const full = countTriangles(bike.root)
  bike.loot(true)
  const looted = countTriangles(bike.root)
  expect(looted).toBeLessThan(full)
  bike.loot(false)
  expect(countTriangles(bike.root)).toBe(full)
})

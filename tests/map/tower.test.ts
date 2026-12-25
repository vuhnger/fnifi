import * as THREE from 'three'
import { expect, it } from 'vitest'
import { FLOOR_HEIGHT, doors, roomById } from '../../shared/map/building.ts'
import { DOOR_HEIGHT } from '../../shared/map/shapes.ts'
import { isInTower } from '../../shared/map/tower.ts'
import type { Materials } from '../../src/render/engine/materials.ts'
import { createTowerShell } from '../../src/render/map/shell/tower.ts'

const entrances = doors.filter(({ floor, rooms }) => {
  const sides = rooms.map((id) => roomById(floor, id))
  return sides.some(({ kind }) => kind === 'outdoor') && sides.some((side) => isInTower(side) && side.kind !== 'outdoor')
})
const shell = createTowerShell({ facade: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }) } as Materials)

function isCovered({ floor, x, z, alongX }: (typeof doors)[number], along: number, height: number) {
  const outward = alongX ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)
  const threshold = new THREE.Vector3(x + (alongX ? along : 0), floor * FLOOR_HEIGHT + height, z + (alongX ? 0 : along))
  return new THREE.Raycaster(threshold, outward, 0, 2).intersectObject(shell).length > 0
}

it('leaves both ways into the tower open in its shell', () => {
  expect(entrances.map(({ floor }) => floor)).toEqual([0, 1])
  for (const door of entrances) {
    for (const along of [-0.9, -0.4, 0, 0.4, 0.9]) for (const height of [0.02, 0.3, 1, 1.6, DOOR_HEIGHT]) expect(isCovered(door, along, height), `${door.floor}: ${along}, ${height}`).toBe(false)
    expect(isCovered(door, 0, FLOOR_HEIGHT - 0.3)).toBe(true)
  }
})

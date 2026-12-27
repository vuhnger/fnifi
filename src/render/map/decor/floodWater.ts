import * as THREE from 'three'
import { FLOODED_FLOOR } from '../../../../shared/game/conditions.ts'
import { FLOOR_HEIGHT, isUndergroundRoom, rooms } from '../../../../shared/map/building.ts'
import { merged } from '../../engine/shapes.ts'

const DEPTH = 0.07

const createSurface = () =>
  merged(rooms.filter((room) => room.floor === FLOODED_FLOOR && !isUndergroundRoom(room) && room.kind !== 'lift').flatMap(({ rects }) => rects)
    .map(({ x0, x1, z0, z1 }) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, FLOODED_FLOOR * FLOOR_HEIGHT + DEPTH, (z0 + z1) / 2)))

export class FloodWater {
  readonly root = new THREE.Mesh(createSurface(), new THREE.MeshStandardMaterial({ color: 0x0b1413, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.78 }))

  constructor() {
    this.root.visible = false
  }
}

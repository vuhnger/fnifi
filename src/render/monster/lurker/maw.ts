import * as THREE from 'three'
import { MAW } from '../../../../shared/game/rules.ts'
import { POND_CENTER } from '../../../../shared/map/pond.ts'
import { LEVEL } from '../../map/pond/shell.ts'
import type { Face } from './face.ts'
import { Hair } from './hair.ts'

const SIZE = 50
const LIPS = { y: -0.065, z: 0.105 }
const FADE_METRES = 9
const { smoothstep } = THREE.MathUtils

export class Maw {
  readonly root = new THREE.Group()
  private readonly face: THREE.Mesh
  private readonly hair: Hair
  private readonly wake = new THREE.Vector3()

  constructor({ mesh }: Face) {
    this.face = mesh.clone()
    this.hair = new Hair(mesh.geometry)
    this.root.add(this.face, this.hair.mesh)
    this.root.rotation.x = -Math.PI / 2
    this.root.scale.setScalar(SIZE)
    this.root.position.set(POND_CENTER.x, LEVEL + MAW.lowest - FADE_METRES, POND_CENTER.z)
    this.root.visible = false
  }

  update(dt: number, seconds: number, height: number | null, gape = smoothstep(height ?? MAW.lowest, MAW.lowest, MAW.lowest + FADE_METRES)) {
    const { position } = this.root
    this.root.visible = height !== null && height > MAW.lowest + 0.02
    const goal = LEVEL + (height ?? MAW.lowest) - LIPS.z * SIZE
    if (!this.root.visible) return void (position.y = goal)
    const before = position.y
    position.y += (goal - position.y) * Math.min(1, dt * 5)
    position.z = POND_CENTER.z + LIPS.y * SIZE
    this.face.morphTargetInfluences![0] = gape * (1.08 + 0.14 * Math.sin(seconds * 0.8))
    this.root.rotation.z = Math.sin(seconds * 0.31) * 0.05
    this.wake.set(Math.sin(seconds * 0.4) * 0.3, 0.2, 0.9 - Math.max(-0.6, Math.min(0.6, (position.y - before) / Math.max(dt, 0.005) / 4)))
    this.hair.drift(seconds * 0.5, this.wake)
  }
}

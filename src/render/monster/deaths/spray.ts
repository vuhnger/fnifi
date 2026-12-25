import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import type { DeathStage, Spot } from './deathStage.ts'

const BEADS = 12
const GRAVITY = 9.8

const place = new THREE.Vector3()
const flight = new THREE.Vector3()
const size = new THREE.Vector3()
const matrix = new THREE.Matrix4()
const turn = new THREE.Quaternion()

export class Spray {
  readonly mesh: THREE.InstancedMesh
  private readonly flights: { at: number; velocity: THREE.Vector3; radius: number }[]

  constructor(moments: readonly number[], seed: number, size = 1) {
    const rng = createRng(seed)
    this.flights = moments.flatMap((at) => Array.from({ length: BEADS }, () => ({
      at, velocity: new THREE.Vector3(between(rng, -1.2, 1.2), between(rng, 1.2, 3.3), between(rng, -0.4, 1.6)), radius: size * between(rng, 0.0012, 0.004),
    })))
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x8a0c07, roughness: 0.18 }), this.flights.length)
    this.mesh.frustumCulled = false
  }

  draw(stage: DeathStage, from: Spot, ground: number) {
    const drop = from[2] - ground
    this.flights.forEach(({ at, velocity, radius }, index) => {
      const since = stage.time - at
      stage.place(place, from)
      flight.copy(velocity).applyAxisAngle(THREE.Object3D.DEFAULT_UP, stage.yaw)
      const landing = (flight.y + Math.sqrt(flight.y ** 2 + 2 * GRAVITY * drop)) / GRAVITY
      const flown = Math.max(0, Math.min(since, landing))
      place.addScaledVector(flight, flown)
      place.y -= (GRAVITY / 2) * flown * flown
      if (since <= 0) size.setScalar(0)
      else if (since >= landing) size.set(1.7, 0.15, 1.7).multiplyScalar(radius)
      else size.set(0.7, 1.5, 0.7).multiplyScalar(radius)
      this.mesh.setMatrixAt(index, matrix.compose(place, turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (index * TAU) / 7), size))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { createGeometry } from '../../engine/geometry.ts'

type Lock = { root: THREE.Vector3; out: THREE.Vector3; length: number; phase: number; width: number }

const LOCKS = 240
const JOINTS = 9
const MATERIAL = { color: 0x030403, roughness: 0.75, side: THREE.DoubleSide }
const spot = new THREE.Vector3()
const last = new THREE.Vector3()
const across = new THREE.Vector3()

export class Hair {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  private readonly locks: Lock[]

  constructor(skull: THREE.BufferGeometry) {
    const rng = createRng(23)
    const { position, color, normal } = skull.attributes
    const scalp = Array.from({ length: position.count }, (_, index) => index).filter((index) => color.getX(index) < 0.04)
    this.locks = Array.from({ length: LOCKS }, () => {
      const index = scalp[Math.floor(rng() * scalp.length)]
      return {
        root: new THREE.Vector3().fromBufferAttribute(position, index), out: new THREE.Vector3().fromBufferAttribute(normal, index),
        length: between(rng, 0.2, 0.62), phase: rng() * TAU, width: between(rng, 0.0016, 0.0046),
      }
    })
    const corners = LOCKS * JOINTS * 2
    const indices = this.locks.flatMap((_, lock) => Array.from({ length: JOINTS - 1 }, (__, joint) => {
      const at = (lock * JOINTS + joint) * 2
      return [at, at + 1, at + 2, at + 1, at + 3, at + 2]
    }).flat())
    const normals = this.locks.flatMap(({ out }) => Array.from({ length: JOINTS * 2 }, () => [...out]).flat())
    this.mesh = new THREE.Mesh(createGeometry({ positions: new Array<number>(corners * 3).fill(0), normals, uvs: new Array<number>(corners * 2).fill(0), indices }), new THREE.MeshStandardMaterial(MATERIAL))
    this.mesh.frustumCulled = false
  }

  drift(seconds: number, flow: THREE.Vector3) {
    const { position } = this.mesh.geometry.attributes
    let index = 0
    for (const { root, out, length, phase, width } of this.locks) {
      last.copy(root)
      for (let joint = 0; joint < JOINTS; joint++) {
        const share = joint / (JOINTS - 1)
        const wave = Math.sin(seconds * 0.9 + phase + share * 4.2) * 0.12 * share
        const curl = Math.cos(seconds * 0.63 + phase * 1.7 + share * 3.4) * 0.11 * share
        spot.copy(root).addScaledVector(out, length * share * (0.62 - share * 0.4)).addScaledVector(flow, length * share * share)
        spot.x += wave
        spot.y += curl * 0.6
        spot.z += curl
        across.subVectors(spot, last).cross(out).normalize().multiplyScalar(width * (1 - share ** 3 * 0.9))
        if (joint === 0) across.set(width, 0, 0)
        position.setXYZ(index++, spot.x + across.x, spot.y + across.y, spot.z + across.z)
        position.setXYZ(index++, spot.x - across.x, spot.y - across.y, spot.z - across.z)
        last.copy(spot)
      }
    }
    position.needsUpdate = true
  }
}

import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT, type Floor } from '../../../../shared/map/building.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { clingable } from '../../../../shared/monster/climbing.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { Cloud } from '../../engine/cloud.ts'

const STREAMS = 4
const TRIES = 12
const DUST = { color: [0.15, 0.14, 0.12], density: 0.09, radius: 0.24, seconds: 6.5, height: -CEILING_HEIGHT, haste: 0.7, size: 0.22 } as const
const REACH = [2.2, 6] as const

export class SiftingDust {
  readonly root = new THREE.Group()
  private readonly rng = createRng(5309)
  private readonly streams = Array.from({ length: STREAMS }, () => new Cloud(DUST))
  private isShaking = false

  constructor() {
    this.root.add(...this.streams.map(({ points }) => points))
  }

  update(dt: number, swell: number, floor: Floor, eye: THREE.Vector3) {
    for (const stream of this.streams) stream.update(dt)
    const isShaking = swell !== 0
    if (isShaking && !this.isShaking) for (const stream of this.streams) this.pour(stream, floor, eye)
    this.isShaking = isShaking
  }

  private pour(stream: Cloud, floor: Floor, eye: THREE.Vector3) {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const [angle, gap] = [this.rng() * TAU, between(this.rng, ...REACH)]
      const [x, z] = [eye.x + Math.sin(angle) * gap, eye.z + Math.cos(angle) * gap]
      if (clingable({ floor, x, z })) return stream.start(new THREE.Vector3(x, floor * FLOOR_HEIGHT + CEILING_HEIGHT - 0.3, z))
    }
  }
}

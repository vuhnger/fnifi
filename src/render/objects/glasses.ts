import * as THREE from 'three'
import { lathe } from '../engine/geometry.ts'
import { merged, painted } from '../engine/shapes.ts'

const MOST = 128
const SIDES = 12
const GLASS = { height: 0.15, base: 0.029, rim: 0.037, wall: 0.0025, bottom: 0.009 }
const FOAM = 0.017
const FULL = 0.94
const LAGER = 0xc27a16
const CREAM = 0xf2e6cb

const { lerp } = THREE.MathUtils
const radiusAt = (share: number) => lerp(GLASS.base, GLASS.rim, share) - GLASS.wall

const createTumbler = () => lathe([[0, 0], [GLASS.base, 0], [GLASS.rim, GLASS.height]], SIDES)

function createLager() {
  const { height, bottom } = GLASS
  const top = height * FULL
  const low = (top - FOAM) / height
  return merged([
    painted(lathe([[radiusAt(0), bottom], [radiusAt(low), top - FOAM]], SIDES), LAGER),
    painted(lathe([[radiusAt(low), top - FOAM], [radiusAt(FULL), top], [0, top]], SIDES), CREAM),
  ])
}

const poured = new THREE.Matrix4()

export class Glasses {
  readonly root = new THREE.Group()
  private readonly tumblers: THREE.InstancedMesh
  private readonly lager: THREE.InstancedMesh
  private standing = 0
  private filled = 0

  constructor() {
    const clear = new THREE.MeshStandardMaterial({ color: 0xdfe8ea, roughness: 0.08, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 4 })
    const beer = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 })
    this.lager = new THREE.InstancedMesh(createLager(), beer, MOST)
    this.tumblers = new THREE.InstancedMesh(createTumbler(), clear, MOST)
    for (const mesh of [this.lager, this.tumblers]) {
      mesh.frustumCulled = false
      mesh.count = 0
      this.root.add(mesh)
    }
  }

  clear() {
    this.standing = this.filled = 0
  }

  put(glass: THREE.Matrix4, fill: number) {
    if (this.standing === MOST) return
    this.tumblers.setMatrixAt(this.standing++, glass)
    if (fill < 0.04) return
    const width = radiusAt(fill * FULL) / radiusAt(FULL)
    this.lager.setMatrixAt(this.filled++, poured.makeScale(width, fill, width).premultiply(glass))
  }

  show() {
    for (const [mesh, count] of [[this.tumblers, this.standing], [this.lager, this.filled]] as const) {
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
    }
    this.root.visible = this.standing > 0
  }
}

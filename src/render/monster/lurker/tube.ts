import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { createGeometry } from '../../engine/geometry.ts'

type Section = { width: number; height: number; color: THREE.Color }
type TubeLook = { rings: number; sides: number; bias?: number; sectionAt: (share: number, angle: number, ring: number) => Section }

const METRES = 9
const along = new THREE.Vector3()
const beside = new THREE.Vector3()
const above = new THREE.Vector3()
const middle = new THREE.Vector3()
const outward = new THREE.Vector3()

export class Tube {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  private readonly shares: number[]
  private readonly shape: { cos: number; sin: number; width: number; height: number }[] = []
  private readonly sides: number

  constructor({ rings, sides, bias = 1, sectionAt }: TubeLook, material: THREE.Material) {
    this.sides = sides
    this.shares = Array.from({ length: rings + 1 }, (_, ring) => (ring / rings) ** bias)
    const colors: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    this.shares.forEach((share, ring) => {
      for (let side = 0; side <= sides; side++) {
        const angle = (side / sides) * TAU
        const { width, height, color } = sectionAt(share, angle, ring)
        this.shape.push({ cos: Math.cos(angle), sin: Math.sin(angle), width, height })
        colors.push(color.r, color.g, color.b)
        uvs.push(side / sides, share * METRES)
        if (ring === 0 || side === 0) continue
        const last = ring * (sides + 1) + side
        indices.push(last, last - sides - 2, last - 1, last, last - sides - 1, last - sides - 2)
      }
    })
    const flat = this.shape.flatMap(() => [0, 0, 0])
    const geometry = createGeometry({ positions: flat, normals: [...flat], uvs, indices })
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
  }

  follow(curve: THREE.Curve<THREE.Vector3>) {
    const { position, normal } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>
    this.shares.forEach((share, ring) => {
      curve.getPoint(share, middle)
      curve.getTangent(share, along)
      beside.set(-along.z, 0, along.x)
      if (beside.lengthSq() < 0.02) beside.set(1, 0, 0)
      beside.normalize()
      above.crossVectors(beside, along).normalize()
      if (above.y < -0.02) above.negate()
      beside.crossVectors(along, above)
      for (let side = 0; side <= this.sides; side++) {
        const index = ring * (this.sides + 1) + side
        const { cos, sin, width, height } = this.shape[index]
        outward.copy(beside).multiplyScalar(cos * width).addScaledVector(above, sin * height)
        position.setXYZ(index, middle.x + outward.x, middle.y + outward.y, middle.z + outward.z)
        outward.normalize()
        normal.setXYZ(index, outward.x, outward.y, outward.z)
      }
    })
    position.needsUpdate = normal.needsUpdate = true
  }
}

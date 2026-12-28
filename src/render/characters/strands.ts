import * as THREE from 'three'
import { createRng } from '../../../shared/common/rng.ts'

type Strand = { length: number; toward: THREE.Vector3; color: THREE.Color; width: number }
type Style = (at: THREE.Vector3, normal: THREE.Vector3, random: () => number) => Strand | null

const JOINTS = [0, 0.4, 0.75, 1]
const CURVE = 1.6
const edge = new THREE.Vector3()
const side = new THREE.Vector3()
const along = new THREE.Vector3()
const point = new THREE.Vector3()

export function growStrands({ geometry }: THREE.SkinnedMesh, toBind: THREE.Matrix4, perSquareMetre: number, style: Style, seed = 1) {
  const random = createRng(seed)
  const { position, skinIndex, skinWeight } = geometry.attributes
  const index = geometry.index!
  const vertices = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toBind))
  const [positions, normals, colors, bones, weights, indices]: number[][] = [[], [], [], [], [], []]
  const triangle = new THREE.Triangle()
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    triangle.set(vertices[corners[0]!]!, vertices[corners[1]!]!, vertices[corners[2]!]!)
    const normal = triangle.getNormal(new THREE.Vector3())
    const wanted = triangle.getArea() * perSquareMetre
    const count = Math.floor(wanted) + (random() < wanted % 1 ? 1 : 0)
    for (let j = 0; j < count; j++) {
      const [u, v] = [Math.sqrt(random()), random()]
      const root = triangle.a.clone().multiplyScalar(1 - u).addScaledVector(triangle.b, u * (1 - v)).addScaledVector(triangle.c, u * v)
      const strand = style(root, normal, random)
      if (!strand) continue
      const first = positions.length / 3
      along.copy(strand.toward).normalize()
      side.crossVectors(along, normal).add(edge.set(random() - 0.5, random() - 0.5, random() - 0.5)).normalize()
      JOINTS.forEach((share, joint) => {
        point.copy(root).addScaledVector(normal, strand.length * 0.35 * (1 - (1 - share) ** CURVE)).addScaledVector(along, strand.length * share ** CURVE)
        for (const outward of [-1, 1]) {
          edge.copy(point).addScaledVector(side, outward * strand.width * (1 - share * 0.8))
          positions.push(...edge)
          normals.push(...normal)
          colors.push(...strand.color.toArray())
          for (let slot = 0; slot < 4; slot++) {
            bones.push(skinIndex.getComponent(corners[0]!, slot))
            weights.push(skinWeight.getComponent(corners[0]!, slot))
          }
        }
        const corner = first + joint * 2
        if (joint) indices.push(corner - 2, corner - 1, corner, corner, corner - 1, corner + 1)
      })
    }
  }
  const strands = new THREE.BufferGeometry()
  for (const [name, values, size] of [['position', positions, 3], ['normal', normals, 3], ['color', colors, 3], ['skinWeight', weights, 4]] as const) strands.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
  strands.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4))
  strands.setIndex(indices)
  return strands
}

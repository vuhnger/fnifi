import * as THREE from 'three'
import type { Assets, CharacterName, ClipName } from '../../engine/assets.ts'
import { Character } from '../../characters/character.ts'

export type Figure = { body: THREE.BufferGeometry; head: THREE.BufferGeometry; neck: THREE.Vector3; hips: THREE.Vector3 }

const BODY_CELL = 0.03
const HEAD_CELL = 0.017

class Simplifier {
  private readonly cells = new Map<string, number>()
  private readonly sums: number[] = []
  private readonly counts: number[] = []
  private readonly triangles: number[] = []
  private readonly size: number

  constructor(size: number) {
    this.size = size
  }

  private vertex({ x, y, z }: THREE.Vector3) {
    const key = `${Math.round(x / this.size)},${Math.round(y / this.size)},${Math.round(z / this.size)}`
    const index = this.cells.get(key) ?? this.counts.push(0) - 1
    this.cells.set(key, index)
    this.counts[index]++
    ;[x, y, z].forEach((value, axis) => (this.sums[index * 3 + axis] = (this.sums[index * 3 + axis] ?? 0) + value))
    return index
  }

  add(corners: THREE.Vector3[]) {
    const [a, b, c] = corners.map((corner) => this.vertex(corner))
    if (a !== b && b !== c && a !== c) this.triangles.push(a, b, c)
  }

  build() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.sums.map((sum, index) => sum / this.counts[Math.floor(index / 3)]), 3))
    geometry.setIndex(this.triangles)
    geometry.computeVertexNormals()
    return geometry
  }
}

function rounded(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes
  const middle = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute).getCenter(new THREE.Vector3())
  const outward = new THREE.Vector3()
  const own = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    outward.fromBufferAttribute(position, i).sub(middle).normalize()
    own.fromBufferAttribute(normal, i)
    if (own.dot(outward) < 0) own.negate()
    outward.lerp(own, 0.35).normalize()
    normal.setXYZ(i, outward.x, outward.y, outward.z)
  }
  return geometry
}

export function sculpt(assets: Assets, name: CharacterName, clip: ClipName, pose: (character: Character) => void = () => undefined): Figure {
  const character = new Character(assets, name)
  character.play(clip, 0)
  character.update(0.4)
  character.root.updateMatrixWorld(true)
  pose(character)
  character.root.updateMatrixWorld(true)
  const skull = character.bone('Head')
  const body = new Simplifier(BODY_CELL)
  const head = new Simplifier(HEAD_CELL)
  character.root.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh)) return
    object.skeleton.update()
    const upper = new Set<number>()
    object.skeleton.bones.forEach((bone, index) => {
      let above: THREE.Object3D | null = bone
      while (above && above !== skull) above = above.parent
      if (above) upper.add(index)
    })
    const { position, skinIndex, skinWeight } = object.geometry.attributes
    const points = Array.from({ length: position.count }, (_, index) => object.getVertexPosition(index, new THREE.Vector3()).applyMatrix4(object.matrixWorld))
    const crown = points.map((_, vertex) => [0, 1, 2, 3].reduce((sum, slot) => sum + (upper.has(skinIndex.getComponent(vertex, slot)) ? skinWeight.getComponent(vertex, slot) : 0), 0) > 0.5)
    const index = object.geometry.index
    const count = index?.count ?? position.count
    for (let corner = 0; corner < count; corner += 3) {
      const triangle = [corner, corner + 1, corner + 2].map((entry) => index?.getX(entry) ?? entry)
      const target = triangle.filter((vertex) => crown[vertex]).length >= 2 ? head : body
      target.add(triangle.map((vertex) => points[vertex]))
    }
  })
  const neck = skull.getWorldPosition(new THREE.Vector3())
  const hips = character.bone('Pelvis').getWorldPosition(new THREE.Vector3())
  return { body: body.build(), head: rounded(head.build()), neck, hips }
}

export const gloom = (color = 0x17181c) => new THREE.MeshStandardMaterial({ color, roughness: 0.94, metalness: 0 })

import * as THREE from 'three'
import { createCanvas } from '../engine/canvas.ts'
import { createGeometry } from '../engine/geometry.ts'

const NUDGE = 0.01

export function bakeSkin(mesh: THREE.SkinnedMesh) {
  const { position, normal, uv } = mesh.geometry.attributes
  const [positions, normals, uvs]: number[][] = [[], [], []]
  const [point, tip, resting] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < position.count; i++) {
    resting.fromBufferAttribute(position, i)
    mesh.applyBoneTransform(i, point.copy(resting)).applyMatrix4(mesh.matrixWorld)
    mesh.applyBoneTransform(i, tip.fromBufferAttribute(normal, i).multiplyScalar(NUDGE).add(resting)).applyMatrix4(mesh.matrixWorld)
    positions.push(...point)
    normals.push(...tip.sub(point).normalize())
    uvs.push(uv.getX(i), uv.getY(i))
  }
  return createGeometry({ positions, normals, uvs, indices: [...mesh.geometry.index!.array] })
}

export function weighVertices({ skeleton, geometry }: THREE.SkinnedMesh, top: THREE.Object3D) {
  const { skinIndex, skinWeight } = geometry.attributes
  const below = new Set<THREE.Object3D>()
  top.traverse((bone) => below.add(bone))
  const isBelow = skeleton.bones.map((bone) => below.has(bone))
  return Array.from({ length: skinIndex.count }, (_, vertex) =>
    [0, 1, 2, 3].reduce((sum, slot) => sum + (isBelow[skinIndex.getComponent(vertex, slot)] ? skinWeight.getComponent(vertex, slot) : 0), 0))
}

export function cornersWithin(geometry: THREE.BufferGeometry, weights: readonly number[]) {
  const { array } = geometry.index!
  const kept: number[] = []
  for (let i = 0; i < array.length; i += 3) {
    const corners = [array[i]!, array[i + 1]!, array[i + 2]!]
    if (corners.every((vertex) => weights[vertex]! > 0.5)) kept.push(...corners)
  }
  return kept
}

export function readColors({ image }: THREE.Texture) {
  const { width, height } = image as HTMLCanvasElement
  const { context } = createCanvas(width, height, { willReadFrequently: true })
  context.drawImage(image as HTMLCanvasElement, 0, 0)
  const { data } = context.getImageData(0, 0, width, height)
  return (u: number, v: number, into: THREE.Color) => {
    const [x, y] = [Math.floor((((u % 1) + 1) % 1) * width), Math.floor((((v % 1) + 1) % 1) * height)]
    const at = (y * width + x) * 4
    return into.setRGB(data[at]! / 255, data[at + 1]! / 255, data[at + 2]! / 255, THREE.SRGBColorSpace)
  }
}

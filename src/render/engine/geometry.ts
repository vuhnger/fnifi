import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export type SurfaceData = { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }
export type PlacedGeometry = { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }
export type Part = PlacedGeometry & { material: THREE.Material }

export const UP = new THREE.Vector3(0, 1, 0)
export const AHEAD = new THREE.Vector3(0, 0, 1)
export const IN_PLACE = new THREE.Matrix4()

export function createGeometry({ positions, normals, uvs, indices }: SurfaceData) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

export function createSmoothGeometry({ positions, uvs, indices }: Omit<SurfaceData, 'normals'>) {
  const geometry = createGeometry({ positions, normals: positions.map(() => 0), uvs, indices })
  geometry.computeVertexNormals()
  return geometry
}

function appendGeometry(data: SurfaceData, { geometry, matrix }: PlacedGeometry) {
  const { position, normal, uv } = geometry.attributes
  const turn = new THREE.Matrix3().getNormalMatrix(matrix)
  const point = new THREE.Vector3()
  const first = data.positions.length / 3
  for (let i = 0; i < position.count; i++) {
    data.positions.push(...point.fromBufferAttribute(position, i).applyMatrix4(matrix))
    data.normals.push(...point.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize())
    data.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0)
  }
  const count = geometry.index?.count ?? position.count
  for (let i = 0; i < count; i++) data.indices.push(first + (geometry.index ? geometry.index.getX(i) : i))
}

export function mergeGeometries(placed: PlacedGeometry[]) {
  const data: SurfaceData = { positions: [], normals: [], uvs: [], indices: [] }
  for (const entry of placed) appendGeometry(data, entry)
  return createGeometry(data)
}

export const mergeInPlace = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((geometry) => ({ geometry, matrix: IN_PLACE })))

export const mergeByMaterial = (parts: Part[]) => [...Map.groupBy(parts, ({ material }) => material)].map(([material, members]) => ({ material, geometry: mergeGeometries(members) }))

export const lathe = (points: [number, number][], sides = 20) => new THREE.LatheGeometry(points.map(([radius, y]) => new THREE.Vector2(radius, y)), sides)

export const createOutline = (geometry: THREE.BufferGeometry) => new THREE.BufferGeometry().setAttribute('position', geometry.attributes.position).setIndex(geometry.index)

export function createShadowGeometry(geometry: THREE.BufferGeometry, tolerance: number, isDoubleSided = false) {
  const simple = mergeVertices(createOutline(geometry), tolerance)
  const { array } = simple.index!
  const indices: number[] = []
  for (let i = 0; i < array.length; i += 3) {
    const [a, b, c] = [array[i]!, array[i + 1]!, array[i + 2]!]
    if (a === b || b === c || c === a) continue
    indices.push(a, b, c)
    if (isDoubleSided) indices.push(c, b, a)
  }
  return simple.setIndex(indices)
}

export function createParticles(count: number, material: THREE.ShaderMaterial) {
  const seeds = Float32Array.from({ length: count * 3 }, Math.random)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return points
}

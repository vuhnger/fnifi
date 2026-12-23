import * as THREE from 'three'

export const CHUNK = 24
export const chunkOf = (floor: number, x: number) => `${floor}:${Math.floor(x / CHUNK)}`

type Point = [x: number, y: number, z: number]
type Bucket = { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }

const edgeA = new THREE.Vector3()
const edgeB = new THREE.Vector3()

export class Batch<Key extends string> {
  private readonly buckets = new Map<string, Bucket>()
  private readonly scale: (key: Key) => number

  constructor(scale: (key: Key) => number) {
    this.scale = scale
  }

  private bucket(key: Key, chunk: string) {
    const name = `${key}|${chunk}`
    let bucket = this.buckets.get(name)
    if (!bucket) this.buckets.set(name, (bucket = { positions: [], normals: [], uvs: [], indices: [] }))
    return bucket
  }

  quad(key: Key, chunk: string, a: Point, b: Point, c: Point, d: Point, fit?: [number, number, number, number]) {
    const { positions, normals, uvs, indices } = this.bucket(key, chunk)
    const first = positions.length / 3
    edgeA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    edgeB.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])
    const normal = edgeA.cross(edgeB).normalize()
    const size = this.scale(key)
    const flat = Math.abs(normal.y) > 0.7
    const alongX = Math.abs(normal.z) >= Math.abs(normal.x)
    const corners = [a, b, c, d]
    corners.forEach((point, index) => {
      positions.push(...point)
      normals.push(normal.x, normal.y, normal.z)
      if (fit) uvs.push(index === 0 || index === 3 ? fit[0] : fit[2], index < 2 ? fit[1] : fit[3])
      else if (flat) uvs.push(point[0] / size, -point[2] / size)
      else uvs.push((alongX ? point[0] : point[2]) / size, point[1] / size)
    })
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  box(key: Key, chunk: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.quad(key, chunk, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
    this.quad(key, chunk, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
    this.quad(key, chunk, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1])
    this.quad(key, chunk, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
    this.quad(key, chunk, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0])
    this.quad(key, chunk, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1])
  }

  meshes(materials: Record<Key, THREE.Material>) {
    return [...this.buckets].map(([name, { positions, normals, uvs, indices }]) => {
      const [key, chunk] = name.split('|') as [Key, string]
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      geometry.setIndex(indices)
      const mesh = new THREE.Mesh(geometry, materials[key])
      mesh.matrixAutoUpdate = false
      return { mesh, key, chunk }
    })
  }
}

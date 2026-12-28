import * as THREE from 'three'
import { UP } from '../engine/geometry.ts'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { BENT, KNOT_SPACING, SLANT } from '../engine/displacement.ts'

type Plane = { normal: THREE.Vector3; spacing: number; range: readonly [number, number] }

const PLANES: Plane[] = [
  { normal: new THREE.Vector3(1, SLANT, 0), spacing: KNOT_SPACING, range: BENT.along },
  { normal: new THREE.Vector3(0, SLANT, 1), spacing: KNOT_SPACING, range: BENT.across },
  { normal: UP, spacing: FLOOR_HEIGHT, range: [-FLOOR_HEIGHT, 12 * FLOOR_HEIGHT] },
]
const TOLERANCE = 0.01

class Cutter {
  private readonly values: Record<string, number[]>
  private readonly sizes: Record<string, number>
  private readonly known = new Map<string, number>()
  private readonly point = new THREE.Vector3()
  readonly indices: number[] = []

  constructor(geometry: THREE.BufferGeometry) {
    const attributes = Object.entries(geometry.attributes)
    this.values = Object.fromEntries(attributes.map(([name, attribute]) => [name, Array.from(attribute.array)]))
    this.sizes = Object.fromEntries(attributes.map(([name, { itemSize }]) => [name, itemSize]))
  }

  getHeight(vertex: number, { normal, spacing }: Plane) {
    return this.point.fromArray(this.values.position!, vertex * 3).dot(normal) / spacing
  }

  private between(a: number, b: number, share: number, plane: string) {
    const key = a < b ? `${a} ${b} ${plane}` : `${b} ${a} ${plane}`
    const found = this.known.get(key)
    if (found !== undefined) return found
    const vertex = this.values.position!.length / 3
    for (const [name, values] of Object.entries(this.values)) {
      const size = this.sizes[name]!
      for (let i = 0; i < size; i++) values.push(values[a * size + i]! * (1 - share) + values[b * size + i]! * share)
    }
    this.known.set(key, vertex)
    return vertex
  }

  split(shape: number[], plane: Plane, level: number, key: string) {
    const [below, above]: [number[], number[]] = [[], []]
    shape.forEach((vertex, index) => {
      const next = shape[(index + 1) % shape.length]!
      const [from, to] = [this.getHeight(vertex, plane) - level, this.getHeight(next, plane) - level]
      if (from <= TOLERANCE) below.push(vertex)
      if (from >= -TOLERANCE) above.push(vertex)
      if (Math.min(from, to) >= -TOLERANCE || Math.max(from, to) <= TOLERANCE) return
      const middle = this.between(vertex, next, from / (from - to), key)
      below.push(middle)
      above.push(middle)
    })
    return [below, above]
  }

  add(shape: number[]) {
    for (let i = 2; i < shape.length; i++) this.indices.push(shape[0]!, shape[i - 1]!, shape[i]!)
  }

  finish(geometry: THREE.BufferGeometry) {
    const result = new THREE.BufferGeometry()
    for (const [name, values] of Object.entries(this.values)) {
      const { itemSize, normalized, array } = geometry.attributes[name]!
      const type = array.constructor as new (values: number[]) => THREE.TypedArray
      result.setAttribute(name, new THREE.BufferAttribute(new type(values), itemSize, normalized))
    }
    return result.setIndex(this.indices)
  }
}

const point = new THREE.Vector3()
const [low, high] = [new THREE.Vector3(), new THREE.Vector3()]

function isLong({ index, attributes: { position } }: THREE.BufferGeometry, first: number, longest: number) {
  low.setScalar(Infinity)
  high.setScalar(-Infinity)
  for (let corner = 0; corner < 3; corner++) {
    point.fromBufferAttribute(position!, index!.getX(first + corner))
    low.min(point)
    high.max(point)
  }
  high.sub(low)
  return Math.max(high.x, high.z) + high.y * SLANT >= longest
}

function hasLongTriangle(geometry: THREE.BufferGeometry, longest: number) {
  for (let first = 0; first < geometry.index!.count; first += 3) if (isLong(geometry, first, longest)) return true
  return false
}

export function cutAtKnots(geometry: THREE.BufferGeometry, longest: number) {
  if (!hasLongTriangle(geometry, longest)) return geometry
  const cutter = new Cutter(geometry)
  const index = geometry.index!
  let isCut = false
  for (let first = 0; first < index.count; first += 3) {
    if (!isLong(geometry, first, longest)) {
      cutter.add([index.getX(first), index.getX(first + 1), index.getX(first + 2)])
      continue
    }
    let shapes = [[index.getX(first), index.getX(first + 1), index.getX(first + 2)]]
    PLANES.forEach((plane, family) => {
      const heights = shapes.flat().map((vertex) => cutter.getHeight(vertex, plane))
      const [low, high] = [Math.max(plane.range[0] / plane.spacing - 1, Math.min(...heights)), Math.min(plane.range[1] / plane.spacing + 1, Math.max(...heights))]
      if ((high - low) * plane.spacing < longest) return
      for (let level = Math.ceil(low + TOLERANCE); level < high - TOLERANCE; level++) {
        isCut = true
        shapes = shapes.flatMap((shape) => cutter.split(shape, plane, level, `${family} ${level}`)).filter((shape) => shape.length > 2)
      }
    })
    for (const shape of shapes) cutter.add(shape)
  }
  return isCut ? cutter.finish(geometry) : geometry
}

const isStill = (object: THREE.Object3D): object is THREE.Mesh<THREE.BufferGeometry> =>
  object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh) && !(object.material instanceof THREE.ShaderMaterial)

export function cutStatic(roots: THREE.Object3D[], longest: number) {
  for (const root of roots) {
    root.updateMatrixWorld(true)
    root.traverse((object) => {
      if (!isStill(object)) return
      const placed = object.geometry.clone().applyMatrix4(object.matrixWorld)
      if (!placed.index) placed.setIndex([...Array(placed.attributes.position!.count).keys()])
      object.geometry = cutAtKnots(placed, longest).applyMatrix4(object.matrixWorld.clone().invert())
    })
  }
}

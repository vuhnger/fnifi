import * as THREE from 'three'
import { clamp } from '../../../../shared/common/math.ts'

export type Triple = readonly [x: number, y: number, z: number]
export type Field = (x: number, y: number, z: number) => number

const GRADIENT_STEP = 0.0015

export const ball = ([cx, cy, cz]: Triple, [rx, ry, rz]: Triple): Field => (x, y, z) => {
  const [px, py, pz] = [(x - cx) / rx, (y - cy) / ry, (z - cz) / rz]
  const reach = Math.hypot(px, py, pz)
  return reach < 1e-6 ? -Math.min(rx, ry, rz) : (reach * (reach - 1)) / Math.hypot(px / rx, py / ry, pz / rz)
}

export const limb = (from: Triple, to: Triple, radius: number, end = radius): Field => {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  const square = dx * dx + dy * dy + dz * dz
  return (x, y, z) => {
    const along = clamp(((x - from[0]) * dx + (y - from[1]) * dy + (z - from[2]) * dz) / square, 0, 1)
    return Math.hypot(x - from[0] - dx * along, y - from[1] - dy * along, z - from[2] - dz * along) - radius - (end - radius) * along
  }
}

export const mirrored = (field: Field): Field => (x, y, z) => field(Math.abs(x), y, z)

export const blend = (softness: number, ...fields: Field[]): Field => (x, y, z) =>
  fields.reduce((nearest, field) => {
    const next = field(x, y, z)
    const overlap = Math.max(softness - Math.abs(nearest - next), 0) / softness
    return Math.min(nearest, next) - overlap * overlap * softness * 0.25
  }, Infinity)

export const carve = (field: Field, hollow: Field): Field => (x, y, z) => Math.max(field(x, y, z), -hollow(x, y, z))

const slopeAt = (field: Field, x: number, y: number, z: number) =>
  new THREE.Vector3(
    field(x + GRADIENT_STEP, y, z) - field(x - GRADIENT_STEP, y, z),
    field(x, y + GRADIENT_STEP, z) - field(x, y - GRADIENT_STEP, z),
    field(x, y, z + GRADIENT_STEP) - field(x, y, z - GRADIENT_STEP),
  ).normalize()

type Grid = { steps: number[]; values: Float32Array; getSpot: (index: number) => number[]; isInner: (spot: number[]) => boolean }

const AXES = [0, 1, 2]
const corners = Array.from({ length: 8 }, (_, corner) => [corner & 1, (corner >> 1) & 1, corner >> 2])
const edges = corners.flatMap((from, a) => AXES.filter((axis) => from[axis] === 0).map((axis) => [a, a + (1 << axis)]))

const isCut = ({ values }: Grid, a: number, b: number) => values[a] < 0 !== values[b] < 0

function sample(field: Field, min: Triple, max: Triple, cell: number): Grid {
  const size = min.map((low, axis) => Math.ceil((max[axis] - low) / cell) + 1)
  const steps = [1, size[0], size[0] * size[1]]
  const getSpot = (index: number) => [index % size[0], Math.floor(index / steps[1]) % size[1], Math.floor(index / steps[2])]
  const values = Float32Array.from({ length: steps[2] * size[2] }, (_, index) => {
    const [x, y, z] = getSpot(index).map((step, axis) => min[axis] + step * cell)
    return field(x, y, z)
  })
  return { steps, values, getSpot, isInner: (spot) => spot.every((step, axis) => step < size[axis] - 1) }
}

function findCrossing(grid: Grid, index: number) {
  const offsets = corners.map((corner) => corner.reduce((sum, bit, axis) => sum + bit * grid.steps[axis], index))
  const cuts = edges.filter(([a, b]) => isCut(grid, offsets[a], offsets[b]))
  if (cuts.length === 0) return null
  const crossings = cuts.map(([a, b]) => {
    const [from, to] = [grid.values[offsets[a]], grid.values[offsets[b]]]
    return AXES.map((axis) => corners[a][axis] + (corners[b][axis] - corners[a][axis]) * (from / (from - to)))
  })
  return AXES.map((axis) => crossings.reduce((sum, crossing) => sum + crossing[axis], 0) / crossings.length)
}

function connect(grid: Grid, vertices: ReadonlyMap<number, number>) {
  const faces: number[] = []
  for (const index of vertices.keys()) {
    for (const axis of AXES.filter((axis) => isCut(grid, index, index + grid.steps[axis]))) {
      const [b, c] = [grid.steps[(axis + 1) % 3], grid.steps[(axis + 2) % 3]]
      const ring = [index, index - b, index - b - c, index - c].map((cell) => vertices.get(cell)!)
      const [p, q, r, s] = grid.values[index] < 0 ? ring : ring.toReversed()
      faces.push(p, q, r, p, r, s)
    }
  }
  return faces
}

export function createSurface(field: Field, min: Triple, max: Triple, cell: number) {
  const grid = sample(field, min, max, cell)
  const vertices = new Map<number, number>()
  const positions: number[] = []
  const normals: number[] = []
  for (let index = 0; index < grid.values.length; index++) {
    const spot = grid.getSpot(index)
    const crossing = grid.isInner(spot) && findCrossing(grid, index)
    if (!crossing) continue
    const [x, y, z] = crossing.map((share, axis) => min[axis] + (spot[axis] + share) * cell)
    const slope = slopeAt(field, x, y, z)
    const depth = clamp(field(x, y, z), -cell / 2, cell / 2)
    vertices.set(index, vertices.size)
    positions.push(x - slope.x * depth, y - slope.y * depth, z - slope.z * depth)
    normals.push(slope.x, slope.y, slope.z)
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    .setIndex(connect(grid, vertices))
}

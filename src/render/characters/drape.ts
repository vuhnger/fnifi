import * as THREE from 'three'
import { createGeometry } from '../engine/geometry.ts'

const SECTORS = 72
const SECTOR = (Math.PI * 2) / SECTORS
const HEM_TURN = 0.05

type Axis = (y: number) => THREE.Vector3
type Cloth = {
  heights: number[]
  axis: Axis
  ease: number
  columns: number
  opening: (y: number) => number
  isFront: boolean
  pleats: number
  depth: (y: number) => number
  flare: (y: number) => number
}

const sectorOf = (angle: number) => ((Math.round(angle / SECTOR) % SECTORS) + SECTORS) % SECTORS

function reachOf(points: THREE.Vector3[], centre: THREE.Vector3, low: number, high: number) {
  const reach = new Float32Array(SECTORS)
  for (const { x, y, z } of points) {
    if (y < low || y > high) continue
    const sector = sectorOf(Math.atan2(x - centre.x, z - centre.z))
    reach[sector] = Math.max(reach[sector]!, Math.hypot(x - centre.x, z - centre.z))
  }
  return reach
}

function stretch(reach: Float32Array) {
  const support = reach.map((_, side) => Math.max(...reach.map((radius, sector) => radius * Math.cos((sector - side) * SECTOR))))
  return reach.map((_, sector) => {
    let radius = Infinity
    for (let offset = 1 - SECTORS / 4; offset < SECTORS / 4; offset++) radius = Math.min(radius, support[(sector + offset + SECTORS) % SECTORS]! / Math.cos(offset * SECTOR))
    return radius
  })
}

function hang(points: THREE.Vector3[], { heights, axis }: Cloth) {
  const rows: Float32Array[] = []
  heights.forEach((y, row) => {
    const centre = axis(y)
    const above = heights[row - 1]
    const reach = reachOf(points, centre, y - 0.02, above ?? Infinity)
    if (above !== undefined) {
      const moved = axis(above).sub(centre)
      rows[row - 1]!.forEach((radius, sector) => {
        const angle = sector * SECTOR
        reach[sector] = Math.max(reach[sector]!, radius + moved.x * Math.sin(angle) + moved.z * Math.cos(angle))
      })
    }
    rows.push(stretch(reach))
  })
  return rows
}

function pleatAt(angle: number, y: number, pleats: number) {
  const bent = angle * pleats * 0.5 + 0.9 * Math.sin(angle * 3 + 1.3) + 0.35 * Math.sin(y * 3.1 + angle * 5)
  return Math.abs(Math.sin(bent)) * 0.75 + Math.abs(Math.sin(bent * 0.53 + 0.8)) * 0.6 - 0.75
}

function sample(row: Float32Array, angle: number) {
  const place = (angle / SECTOR + SECTORS * 2) % SECTORS
  const first = Math.floor(place)
  return THREE.MathUtils.lerp(row[first % SECTORS]!, row[(first + 1) % SECTORS]!, place - first)
}

export function drapeCloth(points: THREE.Vector3[], cloth: Cloth) {
  const { heights, axis, ease, columns, opening, isFront, pleats, depth, flare } = cloth
  const rows = hang(points, cloth)
  const [positions, uvs, indices]: number[][] = [[], [], []]
  heights.forEach((y, row) => {
    const centre = axis(y)
    const gap = opening(y)
    const [from, to] = isFront ? [-gap, gap] : [gap, Math.PI * 2 - gap]
    for (let column = 0; column <= columns; column++) {
      const angle = THREE.MathUtils.lerp(from, to, column / columns)
      const isHem = column === 0 || column === columns
      const radius = row === 0 ? 0 : sample(rows[row]!, angle) + ease + flare(y) + pleatAt(angle, y, pleats) * depth(y) - (isHem ? HEM_TURN : 0)
      positions.push(centre.x + Math.sin(angle) * radius, y, centre.z + Math.cos(angle) * radius)
      uvs.push(angle * 0.4, y)
      if (row === 0 || column === 0) continue
      const at = row * (columns + 1) + column
      indices.push(at, at - columns - 1, at - columns - 2, at, at - columns - 2, at - 1)
    }
  })
  const geometry = createGeometry({ positions, normals: positions.map(() => 0), uvs, indices })
  geometry.computeVertexNormals()
  return geometry
}

import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { createGeometry, type SurfaceData } from '../engine/geometry.ts'

export type Skull = { width: number; depth: number; top: number; middle: number }

const SEGMENTS = 72

function createShell(rows: number, columns: number, at: (along: number, around: number) => THREE.Vector3) {
  const data: SurfaceData = { positions: [], normals: [], uvs: [], indices: [] }
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= columns; j++) {
      data.positions.push(...at(i / rows, j / columns))
      data.normals.push(0, 0, 0)
      data.uvs.push(j / columns, i / rows)
      const corner = i * (columns + 1) + j
      if (i < rows && j < columns) data.indices.push(corner, corner + columns + 1, corner + 1, corner + 1, corner + columns + 1, corner + columns + 2)
    }
  }
  const geometry = createGeometry(data)
  geometry.computeVertexNormals()
  return geometry
}

const domeRadius = (height: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, height) ** 2.4))

export function createBeanie({ width, depth, top, middle }: Skull) {
  const edge = 0.112
  const cuff = 0.05
  const rows = [[0, -0.006], [0, 0.003], [cuff * 0.5, 0.006], [cuff, 0.003], [cuff + 0.002, -0.003]]
  const crown = Array.from({ length: 12 }, (_, i) => (i + 1) / 12)
  const height = top + 0.024 - edge
  const profile = [...rows.map(([y, out]) => ({ y, out, radius: domeRadius((y / height) * 0.9) })), ...crown.map((share) => {
    const y = cuff + (height - cuff) * Math.sin(share * TAU / 4)
    return { y, out: 0, radius: domeRadius(y / height) }
  })]
  return createShell(profile.length - 1, SEGMENTS * 2, (along, around) => {
    const { y, out, radius } = profile[Math.round(along * (profile.length - 1))]
    const angle = -around * TAU
    const rib = Math.round(around * SEGMENTS * 2) % 2 ? 0.0016 : 0
    const reach = radius < 0.01 ? 0 : 1
    const x = Math.sin(angle) * (width * radius + (out + rib) * reach)
    const z = Math.cos(angle) * (depth * radius + (out + rib) * reach)
    return new THREE.Vector3(x, edge + y + z * 0.22, middle + z)
  })
}

export function createCap({ width, depth, top, middle }: Skull) {
  const edge = 0.138
  const height = top + 0.028 - edge
  const crown = createShell(14, SEGMENTS, (along, around) => {
    const angle = -around * TAU
    const y = Math.sin(along * TAU / 4)
    const radius = domeRadius(y)
    const seam = 1 - 0.012 * Math.max(0, 1 - Math.abs(Math.sin(angle * 3)) * 18) * radius
    return new THREE.Vector3(Math.sin(angle) * (width - 0.002) * radius * seam, edge + y * height + Math.cos(angle) * 0.008 * radius, middle + Math.cos(angle) * (depth - 0.002) * radius * seam)
  })
  const brim = createShell(8, 32, (along, around) => {
    const side = around * 2 - 1
    const angle = side * 1.05
    const isUnder = along > 0.5
    const out = (isUnder ? 1 - along : along) * 2 * 0.075 * Math.sqrt(1 - side ** 4)
    return new THREE.Vector3(
      Math.sin(angle) * (width - 0.004 + out * 0.3),
      edge + 0.006 - (isUnder ? 0.004 : 0) - out * 0.22 - side ** 2 * 0.016,
      middle + Math.cos(angle) * (depth - 0.004) + out,
    )
  })
  return [crown, brim]
}

export function createHood({ width, depth, top, middle }: Skull) {
  const OPEN = 0.92
  return createShell(24, SEGMENTS, (along, around) => {
    const roll = Math.min(1, along * 8)
    const angle = OPEN + (Math.max(0, along - 0.125) / 0.875) * (Math.PI - OPEN)
    const turn = around * TAU
    const lip = 1 + Math.sin(roll * Math.PI) * 0.05 - (1 - roll) * 0.05
    const x = Math.sin(angle) * Math.sin(turn) * (width + 0.02 + Math.max(0, -Math.cos(turn)) * 0.02) * lip
    const y = Math.sin(angle) * Math.cos(turn) * lip
    const z = Math.cos(angle) * (depth + 0.03)
    const fold = Math.sin(turn * 5 + angle * 3) * 0.003 * Math.sin(angle)
    return new THREE.Vector3(x + fold, y > 0 ? 0.08 + y * (top - 0.045) : 0.08 + y * 0.2, middle - 0.012 + z)
  })
}

export const createPompom = ({ top, middle }: Skull) => new THREE.IcosahedronGeometry(0.036, 2).translate(0, top + 0.03, middle - 0.01)

export const BROW_TILT = -Math.atan(0.22)

export const createHeadband = ({ width, depth, middle }: Skull) => new THREE.CylinderGeometry(1, 1, 0.045, 48, 1, true).scale(width + 0.008, 1, depth + 0.008).rotateX(BROW_TILT).translate(0, 0.122, middle)

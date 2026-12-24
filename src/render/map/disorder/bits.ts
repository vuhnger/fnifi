import * as THREE from 'three'
import { type Rng, between, pick } from '../../../../shared/common/rng.ts'
import { painted } from '../../oddities/pieces/shapes.ts'

export type Bit = { x: number; y: number; share: number; shape: THREE.BufferGeometry }
export type Disorder = (rng: Rng) => Bit[]

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const INK = 0x1b1d2a
const CURL = 0.16

export function spreadFrom(rng: Rng, count: number, width: number, height: number, bottom: number) {
  const [lobes, start] = [between(rng, 0.12, 0.24), rng() * 9]
  return Array.from({ length: count }, (_, i) => {
    const share = i / count
    const angle = i * GOLDEN_ANGLE + between(rng, -0.25, 0.25)
    const radius = Math.sqrt(share) * (0.85 + lobes * (Math.sin(angle * 3 + start) + Math.sin(angle * 2 + start * 2))) + between(rng, -0.05, 0.05)
    return { share, x: Math.cos(angle) * radius * width, y: bottom + height + Math.sin(angle) * radius * height }
  })
}

function quads(color: number, corners: number[][]) {
  const geometry = new THREE.BufferGeometry()
  const order = corners.flatMap((_, i) => (i % 4 ? [] : [i, i + 1, i + 2, i, i + 2, i + 3]))
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((i) => corners[i]!), 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(order.length * 2), 2))
  geometry.computeVertexNormals()
  return painted(geometry, color)
}

export function strip(color: number, points: [x: number, y: number, z: number][], width: number) {
  return quads(color, points.slice(1).flatMap(([x, y, z], i) => {
    const [fromX, fromY, fromZ] = points[i]!
    const half = (width / 2) * (1 - i / points.length)
    return [[x - half, y, z], [x + half, y, z], [fromX + half, fromY, fromZ], [fromX - half, fromY, fromZ]]
  }))
}

type Sheet = { width: number; height: number; colors: number[]; lines: number }

export function pinSheet(rng: Rng, { width, height, colors, lines }: Sheet, turn: number, x: number, y: number, depth: number): THREE.BufferGeometry[] {
  const [half, fold] = [width / 2, height * -0.15]
  const lift = depth + height * between(rng, 0.2, 1) * CURL
  const paper = quads(pick(rng, colors), [
    [-half, fold, depth], [half, fold, depth], [half, height / 2, depth], [-half, height / 2, depth],
    [-half, -height / 2, lift], [half, -height / 2, lift], [half, fold, depth], [-half, fold, depth],
  ])
  const written = Array.from({ length: lines }, (_, i) => {
    const top = height * (0.36 - (i * 0.46) / lines)
    const end = half * between(rng, 0.1, 0.8)
    return [[-half * 0.8, top - height * 0.035, depth + 0.001], [end, top - height * 0.035, depth + 0.001], [end, top, depth + 0.001], [-half * 0.8, top, depth + 0.001]]
  })
  return [paper, quads(INK, written.flat())].map((shape) => shape.rotateZ(turn).translate(x, y, 0))
}

export const stroke = (color: number, x: number, y: number, length: number, width: number, turn: number, depth: number) =>
  quads(color, [[-width / 2, -length / 2, 0], [width / 2, -length / 2, 0], [width / 3, length / 2, 0], [-width / 3, length / 2, 0]]).rotateZ(turn).translate(x, y, depth)

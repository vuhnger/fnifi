import type { Rect } from './shapes.ts'
import { type Point, clamp } from '../common/math.ts'

export type Segment = { x1: number; z1: number; x2: number; z2: number }

export const findArea = ({ x1, z1, x2, z2 }: Segment): Rect => ({ x0: Math.min(x1, x2), z0: Math.min(z1, z2), x1: Math.max(x1, x2), z1: Math.max(z1, z2) })
export const touches = (a: Rect, b: Rect) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.z0 <= b.z1 && a.z1 >= b.z0

export function pushFromSegment(point: Point, segment: Segment, radius: number) {
  const dx = segment.x2 - segment.x1
  const dz = segment.z2 - segment.z1
  const length = dx * dx + dz * dz
  const t = length === 0 ? 0 : clamp(((point.x - segment.x1) * dx + (point.z - segment.z1) * dz) / length, 0, 1)
  const offsetX = point.x - (segment.x1 + dx * t)
  const offsetZ = point.z - (segment.z1 + dz * t)
  const distance = Math.hypot(offsetX, offsetZ)
  if (distance >= radius) return
  if (distance < 1e-6) {
    const scale = radius / Math.sqrt(length || 1)
    point.x += -dz * scale
    point.z += dx * scale
    return
  }
  point.x += (offsetX / distance) * (radius - distance)
  point.z += (offsetZ / distance) * (radius - distance)
}

export function pushFromRect(point: Point, area: Rect, radius: number) {
  const nearestX = clamp(point.x, area.x0, area.x1)
  const nearestZ = clamp(point.z, area.z0, area.z1)
  const dx = point.x - nearestX
  const dz = point.z - nearestZ
  const distance = Math.hypot(dx, dz)
  if (distance >= radius) return
  if (distance > 1e-6) {
    point.x += (dx / distance) * (radius - distance)
    point.z += (dz / distance) * (radius - distance)
    return
  }
  const exits = [
    [area.x0 - radius - point.x, 0],
    [area.x1 + radius - point.x, 0],
    [0, area.z0 - radius - point.z],
    [0, area.z1 + radius - point.z],
  ]
  const [exitX, exitZ] = exits.reduce((best, exit) => (Math.abs(exit[0] + exit[1]) < Math.abs(best[0] + best[1]) ? exit : best), exits[0])
  point.x += exitX
  point.z += exitZ
}

export function crosses(a: Point, b: Point, wall: Segment): boolean {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px)
  const d1 = side(wall.x1, wall.z1, wall.x2, wall.z2, a.x, a.z)
  const d2 = side(wall.x1, wall.z1, wall.x2, wall.z2, b.x, b.z)
  const d3 = side(a.x, a.z, b.x, b.z, wall.x1, wall.z1)
  const d4 = side(a.x, a.z, b.x, b.z, wall.x2, wall.z2)
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0
}

export function crossesRect(a: Point, b: Point, area: Rect) {
  return (
    crosses(a, b, { x1: area.x0, z1: area.z0, x2: area.x1, z2: area.z1 }) || crosses(a, b, { x1: area.x0, z1: area.z1, x2: area.x1, z2: area.z0 })
  )
}

import * as THREE from 'three'
import type { Box } from './repaint.ts'

const trimmed = new WeakMap<THREE.BufferGeometry, Map<Box[], THREE.BufferGeometry>>()

function trim(whole: THREE.BufferGeometry, boxes: Box[]) {
  const uv = whole.getAttribute('uv')
  const index = whole.getIndex()!
  const isHidden = (corner: number) => boxes.some(([left, top, right, bottom]) => uv.getX(corner) >= left && uv.getX(corner) <= right && uv.getY(corner) >= top && uv.getY(corner) <= bottom)
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (!corners.every(isHidden)) kept.push(...corners)
  }
  const geometry = whole.clone()
  geometry.setIndex(kept)
  return geometry
}

export function withoutParts(whole: THREE.BufferGeometry, boxes: Box[]) {
  const known = trimmed.get(whole) ?? new Map<Box[], THREE.BufferGeometry>()
  trimmed.set(whole, known)
  const geometry = known.get(boxes) ?? trim(whole, boxes)
  known.set(boxes, geometry)
  return geometry
}

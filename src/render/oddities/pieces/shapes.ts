import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { clamp, wrapAngle } from '../../../../shared/common/math.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'

export type Glow = { position: THREE.Vector3; color: number; intensity: number; distance: number }
export type Act = {
  readonly root: THREE.Object3D
  readonly glow?: Glow
  show(view: OddityView | null, powered: boolean): void
  update(dt: number, time: number, eye: THREE.Vector3): void
}

export const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const levelOf = (floor: number) => floor * FLOOR_HEIGHT

export function painted(geometry: THREE.BufferGeometry, color: number) {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry
  const { r, g, b } = new THREE.Color(color)
  const colors = new Float32Array(plain.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
  plain.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return plain
}

export const merged = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)

export function slab(color: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  return painted(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color)
}

export function rod(color: number, from: THREE.Vector3, to: THREE.Vector3, radius: number, end = radius, sides = 10) {
  const geometry = new THREE.CylinderGeometry(end, radius, from.distanceTo(to), sides)
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(at(0, 1, 0), to.clone().sub(from).normalize()))
  return painted(geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2), color)
}

export const flicker = (time: number, seed = 0) => {
  const slow = Math.sin(time * 7.3 + seed) * 0.5 + Math.sin(time * 17.9 + seed * 2.1) * 0.3
  const drop = Math.sin(time * 2.3 + seed) * Math.sin(time * 31 + seed) > 0.72 ? 0.12 : 1
  return (0.78 + slow * 0.24) * drop
}

export const ease = (value: number) => {
  const clamped = clamp(value, 0, 1)
  return clamped * clamped * (3 - 2 * clamped)
}

export const turnTo = (from: number, to: number) => wrapAngle(to - from)

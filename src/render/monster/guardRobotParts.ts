import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { TAU } from '../../../shared/common/math.ts'
import { at, merged, painted, rod, slab } from '../oddities/pieces/shapes.ts'

const SHELL = 0xb4b1a6
const RUBBER = 0x0b0b0c
const GRAPHITE = 0x17181a
const STEEL = 0x6b6e70
const SEAM = 0x1d1c1a
const MOULD = 0x6f6c63
const PLATE = 0x7d4a20
const BAND = 0x4a4a4a
const BAND_LAMP = 0xffffff
const LENS = 0xffffff

export const BELLOWS_FOOT = 0.385
export const NECK_AT = at(0, 0.475, 0.025)
export const HEAD_AT = at(0, 0.075, 0)
export const SHOULDER_AT = at(-0.135, 0.235, 0.175)
export const UPPER_ARM = 0.25
export const FOREARM = 0.27
export const KNUCKLES = at(0, -0.125, 0)
export const THUMB_AT = at(-0.036, -0.05, 0.012)
export const EYES_AT = at(0, 0.123, 0.115)

const PLEATS = 20
const BAND_ARCS = [[0.42, TAU / 2 - 0.42], [TAU / 2 + 0.42, TAU - 0.42]] as const
const LAMPS_PER_ARC = 3
const EYE_GAP = 0.034

const box = (color: number, center: THREE.Vector3, width: number, height: number, depth: number, radius: number) =>
  painted(new RoundedBoxGeometry(width, height, depth, 2, radius).translate(center.x, center.y, center.z), color)

const ball = (color: number, center: THREE.Vector3, radius: number) => painted(new THREE.SphereGeometry(radius, 10, 7).translate(center.x, center.y, center.z), color)

function lathe(color: number, profile: readonly (readonly [number, number])[], from = 0, to = TAU) {
  const points = profile.map(([radius, y]) => new THREE.Vector2(radius, y))
  return painted(new THREE.LatheGeometry(points, Math.ceil((to - from) * 14), from, to - from), color)
}

function frustum(color: number, low: number, high: number, [width, depth]: readonly [number, number], [topWidth, topDepth]: readonly [number, number]) {
  const geometry = new THREE.BoxGeometry(1, high - low, 1).translate(0, (low + high) / 2, 0)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const isTop = position.getY(i) > (low + high) / 2
    position.setX(i, position.getX(i) * (isTop ? topWidth : width))
    position.setZ(i, position.getZ(i) * (isTop ? topDepth : depth))
  }
  geometry.computeVertexNormals()
  return painted(geometry, color)
}

function createWheel(side: number) {
  return [
    rod(RUBBER, at(side * 0.205, 0.1, 0), at(side * 0.252, 0.1, 0), 0.1, 0.1, 28),
    rod(STEEL, at(side * 0.25, 0.1, 0), at(side * 0.258, 0.1, 0), 0.066, 0.058, 22),
    rod(GRAPHITE, at(side * 0.256, 0.1, 0), at(side * 0.262, 0.1, 0), 0.024, 0.02, 12),
  ]
}

export function createBase() {
  const skirt = [[0.24, 0.026], [0.262, 0.026], [0.268, 0.036], [0.268, 0.114], [0.262, 0.122], [0.24, 0.122]] as const
  return merged([
    lathe(SHELL, skirt, -1.13, 1.13),
    lathe(SHELL, skirt, TAU / 2 - 1.13, TAU / 2 + 1.13),
    lathe(RUBBER, [[0.236, 0.05], [0.236, 0.14]]),
    lathe(SHELL, [[0.24, 0.132], [0.266, 0.134], [0.27, 0.142], [0.27, 0.272], [0.264, 0.292], [0.246, 0.306], [0.2, 0.314], [0, 0.318]]),
    ...[-1, 1].flatMap(createWheel),
    box(SHELL, at(0, 0.336, -0.01), 0.36, 0.07, 0.36, 0.024),
    box(SHELL, at(0, 0.37, -0.02), 0.31, 0.05, 0.28, 0.018),
    slab(GRAPHITE, -0.1, 0.371, 0.115, 0.1, 0.377, 0.165),
    box(RUBBER, at(0, 0.19, 0.266), 0.062, 0.082, 0.016, 0.006),
    ...[0.166, 0.19, 0.214].map((y) => slab(PLATE, -0.022, y - 0.007, 0.27, 0.022, y + 0.007, 0.2755)),
    slab(RUBBER, -0.09, 0.12, 0.225, 0.09, 0.136, 0.262),
    rod(RUBBER, at(-0.17, 0.3, -0.17), at(-0.17, 0.34, -0.17), 0.012),
    rod(RUBBER, at(-0.17, 0.34, -0.17), at(-0.178, 0.53, -0.18), 0.006, 0.0045, 8),
  ])
}

export function createBand() {
  return merged(BAND_ARCS.flatMap(([from, to]) => {
    const strip = lathe(BAND, [[0.2712, 0.154], [0.2745, 0.16], [0.2745, 0.18], [0.2745, 0.2], [0.2745, 0.22], [0.2745, 0.24], [0.2712, 0.246]], from, to)
    const { position, color } = strip.attributes
    const [dim, bright] = [new THREE.Color(BAND), new THREE.Color(BAND_LAMP)]
    for (let i = 0; i < position.count; i++) {
      const turn = (Math.atan2(position.getX(i), position.getZ(i)) + TAU) % TAU
      const place = ((turn - from) / (to - from)) * LAMPS_PER_ARC
      const near = Math.max(0, 1 - Math.abs((place % 1) - 0.5) * 5) * Math.max(0, 1 - Math.abs(position.getY(i) - 0.2) / 0.05)
      const { r, g, b } = dim.clone().lerp(bright, near)
      color.setXYZ(i, r, g, b)
    }
    return [strip]
  }))
}

export function createBellows() {
  const step = 1 / PLEATS
  const [inner, outer] = [[0.252, 0.212], [0.276, 0.236]] as const
  return merged(Array.from({ length: PLEATS }, (_, i) => [
    frustum(RUBBER, i * step, (i + 0.5) * step, inner, outer),
    frustum(RUBBER, (i + 0.5) * step, (i + 1) * step, outer, inner),
  ]).flat())
}

export function createTorso() {
  const speaker = Array.from({ length: 19 }, (_, i) => {
    const [radius, angle] = [0.0055 * Math.sqrt(i), i * 2.4]
    const hole = at(Math.cos(angle) * radius, 0.302 + Math.sin(angle) * radius * 0.6, 0.2)
    return rod(RUBBER, hole, hole.clone().add(at(0, 0, 0.0035)), 0.0017, 0.0017, 5)
  })
  return merged([
    box(SHELL, at(0, 0.16, -0.01), 0.272, 0.33, 0.232, 0.03),
    frustum(SHELL, 0.255, 0.325, [0.262, 0.222], [0.352, 0.292]),
    box(SHELL, at(0, 0.385, -0.025), 0.366, 0.135, 0.306, 0.022),
    box(SHELL, at(0, 0.395, 0.15), 0.168, 0.092, 0.11, 0.014),
    box(SHELL, at(0, 0.315, 0.145), 0.13, 0.09, 0.1, 0.02),
    ...[-0.045, 0.045].flatMap((x) => [rod(STEEL, at(x, 0.4, 0.2), at(x, 0.4, 0.2075), 0.0125, 0.0125, 18), rod(RUBBER, at(x, 0.4, 0.2), at(x, 0.4, 0.209), 0.0095, 0.0095, 18)]),
    slab(SEAM, -0.0008, 0.35, 0.2, 0.0008, 0.44, 0.2058),
    slab(SEAM, -0.0008, 0.01, 0.1, 0.0008, 0.24, 0.1065),
    ...speaker,
    slab(GRAPHITE, -0.15, 0.448, -0.165, 0.15, 0.4555, 0.05),
    slab(RUBBER, 0.182, 0.4, -0.12, 0.1848, 0.428, 0.02),
    ...[-0.1, -0.075, -0.05, -0.025].map((z) => slab(STEEL, 0.184, 0.408, z, 0.186, 0.42, z + 0.013)),
    ...[[-0.06, 0.05], [0.06, 0.05], [-0.06, 0.17], [0.06, 0.17]].map(([x, y]) => rod(RUBBER, at(x, y, 0.1), at(x, y, 0.1066), 0.004, 0.004, 10)),
    rod(SHELL, at(0.02, 0.17, 0.13), at(0.02, 0.292, 0.13), 0.062, 0.062, 28),
    rod(SEAM, at(0.02, 0.226, 0.13), at(0.02, 0.2285, 0.13), 0.0628, 0.0628, 28),
    rod(SHELL, at(0.02, SHOULDER_AT.y, 0.14), at(-0.1, SHOULDER_AT.y, SHOULDER_AT.z), 0.047, 0.05, 24),
    rod(SHELL, at(0, 0.45, NECK_AT.z), at(0, NECK_AT.y, NECK_AT.z), 0.052, 0.046, 26),
  ])
}

export function createUpperArm() {
  const elbow = at(0, -UPPER_ARM, 0)
  return merged([
    rod(SHELL, at(0.048, 0, 0), at(-0.022, 0, 0), 0.058, 0.058, 30),
    rod(GRAPHITE, at(-0.022, 0, 0), at(-0.058, 0, 0), 0.053, 0.047, 28),
    rod(GRAPHITE, at(-0.02, -0.02, 0), at(-0.012, -0.075, 0), 0.047, 0.042, 24),
    rod(STEEL, at(-0.012, -0.075, 0), at(-0.012, -0.079, 0), 0.0435, 0.0435, 24),
    rod(RUBBER, at(-0.012, -0.079, 0), at(-0.004, -0.17, 0), 0.041, 0.041, 24),
    rod(GRAPHITE, at(-0.004, -0.17, 0), elbow, 0.0425, 0.046, 24),
    rod(GRAPHITE, elbow.clone().add(at(-0.05, 0, 0)), elbow.clone().add(at(0.05, 0, 0)), 0.048, 0.048, 28),
    ball(GRAPHITE, elbow, 0.05),
  ])
}

export function createForearm() {
  const wrist = at(0, -FOREARM, 0)
  return merged([
    rod(GRAPHITE, at(0, -0.02, 0), at(0, -0.075, 0), 0.045, 0.041, 24),
    rod(RUBBER, at(0, -0.075, 0), at(0, -0.115, 0), 0.039, 0.039, 24),
    rod(SHELL, at(0, -0.1, 0), at(0, -0.155, 0), 0.049, 0.05, 28),
    rod(SHELL, at(0, -0.155, 0), wrist, 0.05, 0.039, 28),
    rod(SEAM, at(0, -0.1535, 0), at(0, -0.1555, 0), 0.0505, 0.0505, 28),
    ball(SHELL, wrist, 0.039),
  ])
}

export function createPalm() {
  return merged([
    rod(STEEL, at(0, -0.026, 0), at(0, -0.05, 0), 0.021, 0.021, 20),
    ...[-0.032, -0.038, -0.044].map((y) => rod(SEAM, at(0, y, 0), at(0, y - 0.002, 0), 0.0218, 0.0218, 20)),
    box(RUBBER, at(0, -0.09, 0), 0.082, 0.085, 0.032, 0.013),
    box(GRAPHITE, at(0, -0.088, -0.013), 0.066, 0.066, 0.018, 0.007),
  ])
}

function createFinger(root: THREE.Vector3, toward: THREE.Vector3, bend: number, lengths: readonly number[]) {
  const joints = [root]
  const direction = toward.clone().normalize()
  for (const length of lengths) {
    joints.push(joints.at(-1)!.clone().addScaledVector(direction, length))
    direction.applyAxisAngle(at(1, 0, 0), bend)
  }
  return joints.slice(1).flatMap((tip, i) => {
    const thickness = 0.0088 - i * 0.0009
    return [ball(GRAPHITE, joints[i], thickness + 0.0018), rod(RUBBER, joints[i], tip, thickness, thickness - 0.0014, 8), ball(RUBBER, tip, thickness - 0.0008)]
  })
}

export function createFingers() {
  const spread = [-0.034, -0.0115, 0.0115, 0.034]
  const reach = [0.92, 1.06, 1.1, 1]
  return merged(spread.flatMap((x, i) => createFinger(at(x, 0, 0), at(x * 4.5, -1, 0), -0.2, [0.05, 0.038, 0.033].map((length) => length * reach[i]))))
}

export const createThumb = () => merged(createFinger(at(0, 0, 0), at(-0.9, -0.75, 0.35), -0.14, [0.045, 0.036, 0.028]))

function createFace() {
  const outline = new THREE.Shape()
  const [half, radius] = [0.055, 0.0745]
  outline.absarc(half, 0, radius, -Math.PI / 2, Math.PI / 2, false)
  outline.absarc(-half, 0, radius, Math.PI / 2, Math.PI * 1.5, false)
  outline.closePath()
  return painted(new THREE.ExtrudeGeometry(outline, { depth: 0.16, bevelSize: 0.012, bevelThickness: 0.016, bevelSegments: 3, curveSegments: 14 }).translate(0, 0.088, -0.062), SHELL)
}

function createEyeSocket(side: number) {
  const x = side * EYE_GAP
  const { y, z } = EYES_AT
  return [
    box(SEAM, at(x, y, z - 0.003), 0.0485, 0.0235, 0.008, 0.0036),
    box(RUBBER, at(x, y, z - 0.002), 0.0455, 0.0205, 0.009, 0.004),
    rod(GRAPHITE, at(x + 0.011, y, z), at(x + 0.011, y, z + 0.0032), 0.0088, 0.008, 18),
    rod(SEAM, at(x - 0.012, y, z), at(x - 0.012, y, z + 0.0028), 0.006, 0.006, 14),
    rod(RUBBER, at(side * 0.067, y, z - 0.004), at(side * 0.067, y, z + 0.0014), 0.0028, 0.0028, 10),
  ]
}

export function createHead() {
  return merged([
    createFace(),
    ...[-1, 1].flatMap(createEyeSocket),
    box(SHELL, at(0, 0.058, 0.1125), 0.044, 0.0075, 0.006, 0.0025),
    slab(MOULD, -0.112, 0.0755, 0.1125, 0.112, 0.0762, 0.1142),
    box(SHELL, at(0, 0.004, 0.045), 0.118, 0.05, 0.13, 0.014),
    box(SHELL, at(0, -0.032, 0.01), 0.086, 0.09, 0.085, 0.016),
    ...[-1, 1].map((side) => rod(GRAPHITE, at(side * 0.043, -0.005, 0.02), at(side * 0.0615, -0.005, 0.02), 0.018, 0.018, 18)),
  ])
}

export const createEyes = () => merged([-1, 1].map((side) => painted(new THREE.CircleGeometry(0.0052, 18).translate(side * EYE_GAP + 0.011, EYES_AT.y, EYES_AT.z + 0.0036), LENS)))

import * as THREE from 'three'
import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { TAU, clamp } from '../../../../shared/common/math.ts'
import { between, pick } from '../../../../shared/common/rng.ts'
import { at, painted, rod, slab } from '../../oddities/pieces/shapes.ts'
import { type Bit, type Disorder, pinSheet, spreadFrom, strip, stroke } from './bits.ts'

const STICKY = { width: 0.086, height: 0.086, colors: [0xd8c34a, 0xe0cf62, 0xcdb53c, 0xd9c558, 0xb9803c], lines: 2 }
const PAGE = { width: 0.21, height: 0.297, colors: [0xc9c3ae, 0xbdb49a, 0xd3cfc0, 0xaaa085], lines: 6 }
const LAYERS = 9
const [STEEL, HANDLE, SCRATCH, LEATHER, INSIDE, HOLE] = [0xa9adae, 0x1c1a18, 0x16130f, 0x1d1410, 0x080605, 0x050505]
const HAIR = [0x0d0a08, 0x14100c, 0x1b130d]
const CABLES = [0x16181b, 0x22262b, 0x3f4a55, 0x1f3f66, 0x8a7a2c, 0x16181b]

const DAYS = { columns: 16, rows: 8 }
const depthOf = (index: number) => 0.007 + (index % LAYERS) * 0.0022

export const pinNotes: Disorder = (rng) =>
  spreadFrom(rng, 230, 1, 0.66, 0.85).flatMap(({ x, y, share }, index) =>
    pinSheet(rng, STICKY, between(rng, -0.22, 0.22), x, y, depthOf(index)).map((shape) => ({ x, y, share, shape })))

const isInFigure = (x: number, y: number) =>
  Math.hypot(x / 0.13, (y - 1.73) / 0.17) < 1 || (Math.abs(x) < 0.29 - Math.abs(y - 1.2) * 0.12 && y > 0.86 && y < 1.55) || (Math.abs(Math.abs(x) - 0.12) < 0.1 && y <= 0.86)

export const pinPages: Disorder = (rng) =>
  spreadFrom(rng, 130, 1.8, 1.05, 0.4).filter(({ y }) => y < CEILING_HEIGHT - 0.2 && y > 0.25).filter(({ x, y }) => !isInFigure(x, y)).flatMap(({ x, y, share }, index) =>
    pinSheet(rng, PAGE, between(rng, -0.35, 0.35), x, y, depthOf(index)).map((shape) => ({ x, y, share, shape })))

export const countDays: Disorder = (rng) => {
  return Array.from({ length: DAYS.columns * DAYS.rows }, (_, group) => {
    const x = (group % DAYS.columns - (DAYS.columns - 1) / 2) * 0.18 + between(rng, -0.015, 0.015)
    const y = 1.95 - Math.floor(group / DAYS.columns) * 0.17 + between(rng, -0.015, 0.015)
    const upright = [0, 1, 2, 3].map((i) => stroke(SCRATCH, x + (i - 1.5) * 0.027, y, between(rng, 0.1, 0.135), 0.009, between(rng, -0.09, 0.09), 0.008))
    return [...upright, stroke(SCRATCH, x, y, 0.16, 0.009, 1.1 + between(rng, -0.12, 0.12), 0.0085)].map((shape) => ({ x, y, share: group / (DAYS.columns * DAYS.rows), shape }))
  }).flat()
}

export const stabCutlery: Disorder = (rng) => {
  const count = 84
  return Array.from({ length: count }, (_, i): Bit[] => {
    const share = i / count
    const [angle, radius] = [Math.sqrt(share) * TAU * 3, 0.06 + share ** 0.6 * 0.95]
    const [x, y] = [Math.cos(angle) * radius, 1.5 + Math.sin(angle) * radius]
    const lean = new THREE.Euler(between(rng, -0.3, 0.3), between(rng, -0.3, 0.3), between(rng, 0, TAU))
    const grip = rng() < 0.6 ? HANDLE : STEEL
    return [slab(STEEL, -0.012, -0.001, 0, 0.012, 0.001, 0.11), slab(grip, -0.011, -0.007, 0.11, 0.011, 0.007, 0.23)]
      .map((shape) => ({ x, y, share, shape: shape.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(lean)).translate(x, y, 0) }))
  }).flat()
}

export const growHair: Disorder = (rng) => {
  const count = 150
  return Array.from({ length: count }, (_, i) => {
    const share = i / count
    const x = (rng() + rng() - 1) * (0.3 + share)
    const length = (0.5 + share * 1.9) * between(rng, 0.55, 1)
    const [sway, out] = [between(rng, -0.12, 0.12), between(rng, 0.015, 0.09)]
    const points = Array.from({ length: 6 }, (_, step): [number, number, number] => {
      const down = step / 5
      return [x + sway * down * down + Math.sin(down * 5 + i) * 0.018, CEILING_HEIGHT - down * length, out + Math.sin(down * 3 + i) * 0.012]
    })
    return { x, y: CEILING_HEIGHT, share, shape: strip(pick(rng, HAIR), points, between(rng, 0.012, 0.034)) }
  })
}

function hangCable(color: number, from: THREE.Vector3, to: THREE.Vector3, sag: number, radius: number) {
  const middle = from.clone().lerp(to, 0.5).setY(Math.max(0.05, Math.min(from.y, to.y) - sag))
  const curve = new THREE.QuadraticBezierCurve3(from, middle, to)
  return painted(new THREE.TubeGeometry(curve, 9, radius, 4), color)
}

export const pullCables: Disorder = (rng) => {
  const source = at(0, 2.72, 0.01)
  const hole = Array.from({ length: 9 }, (_, i) => ({ x: 0, y: CEILING_HEIGHT, share: 0, shape: slab(HOLE, -0.2 + (i % 3) * 0.13, 2.55 + Math.floor(i / 3) * 0.11, 0, -0.05 + (i % 3) * 0.13 + rng() * 0.05, 2.68 + Math.floor(i / 3) * 0.11 + rng() * 0.04, 0.006 + i * 0.0004) }))
  const runs = Array.from({ length: 34 }, (_, i) => {
    const share = i / 34
    const side = i % 2 ? 1 : -1
    const isLoose = rng() < 0.45
    const x = side * between(rng, 0.15, 0.3 + share) * 2
    const to = isLoose ? at(x * 0.6, between(rng, 0.35, 2), between(rng, 0.03, 0.2)) : at(x * 1.2, between(rng, 2.3, 3.1), 0.02)
    const from = source.clone().add(at(between(rng, -0.15, 0.15), between(rng, -0.12, 0.12), 0))
    const [color, radius] = [pick(rng, CABLES), between(rng, 0.006, 0.016)]
    const plug = isLoose ? [rod(0x8d9294, to, to.clone().add(at(0, -0.04, 0.005)), 0.012, 0.01, 4)] : []
    return [hangCable(color, from, to, isLoose ? 0 : between(rng, 0.2, 1.1), radius), ...plug].map((shape) => ({ x: to.x, y: CEILING_HEIGHT, share, shape }))
  })
  return [...hole, ...runs.flat()]
}

const SHOE = { length: 0.29, ground: 0.012 }
const PROFILE: [along: number, half: number, height: number][] = [[0, 0.02, 0.07], [0.06, 0.036, 0.1], [0.3, 0.036, 0.095], [0.48, 0.042, 0.075], [0.72, 0.05, 0.05], [0.92, 0.036, 0.04], [1, 0.012, 0.028]]

function sewShoe() {
  const rings = PROFILE.map(([along, half, height]) => [[-half, 0], [-half * 1.02, height * 0.55], [-half * 0.55, height], [half * 0.55, height], [half * 1.02, height * 0.55], [half, 0]].map(([x, y]) => at(x!, y! + SHOE.ground, (along - 0.5) * SHOE.length)))
  const corners = rings.slice(1).flatMap((ring, i) => ring.slice(1).flatMap((_, j) => {
    const [a, b, c, d] = [rings[i]![j]!, rings[i]![j + 1]!, ring[j + 1]!, ring[j]!]
    return [a, c, b, a, d, c]
  }))
  const upper = new THREE.BufferGeometry().setFromPoints(corners)
  upper.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(corners.length * 2), 2))
  upper.computeVertexNormals()
  const heel = SHOE.length * -0.5
  return [
    painted(upper, LEATHER),
    slab(HANDLE, -0.036, 0, heel + 0.005, 0.036, SHOE.ground, heel + 0.09),
    slab(HANDLE, -0.045, 0, heel + 0.11, 0.045, SHOE.ground, -heel - 0.03),
    slab(INSIDE, -0.02, 0.1, heel + 0.03, 0.02, 0.109, heel + 0.1),
  ]
}

const STEPS = 14
const STRIDE = 0.42

export const walkUp: Disorder = (rng) => {
  const start = between(rng, -0.4, 0.4)
  return Array.from({ length: STEPS }, (_, i) => {
    const side = i % 2 ? 1 : -1
    const way = Math.max(0, i - 1) * STRIDE
    const x = start + side * 0.1
    const [base, climb] = [0.3, CEILING_HEIGHT - 0.35]
    const turn = new THREE.Matrix4().makeRotationY(between(rng, -0.12, 0.12) + side * 0.12)
    const onWall = way > 0 && way < climb
    const place = way === 0
      ? new THREE.Matrix4().makeTranslation(x, 0, base).multiply(new THREE.Matrix4().makeRotationY(Math.PI))
      : onWall
        ? new THREE.Matrix4().makeTranslation(x, way + 0.05, 0).multiply(new THREE.Matrix4().makeBasis(at(1, 0, 0), at(0, 0, 1), at(0, -1, 0))).multiply(new THREE.Matrix4().makeRotationY(Math.PI))
        : new THREE.Matrix4().makeTranslation(x, CEILING_HEIGHT, 0.25 + way - climb).multiply(new THREE.Matrix4().makeRotationZ(Math.PI))
    return sewShoe().map((shape) => ({ x, y: clamp(way, 0, CEILING_HEIGHT), share: i / STEPS, shape: shape.applyMatrix4(place.clone().multiply(turn)) }))
  }).flat()
}

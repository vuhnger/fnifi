import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { createRng } from '../../../shared/common/rng.ts'
import { at, merged, painted, rod } from '../engine/shapes.ts'

const BALL = 0.026
const [ROPE, FLECK, STEEL, BRASS] = [0xd8d6cc, 0xa8242a, 0xb4b7ba, 0xa98a45]
const GRAINS = [0x9c6a42, 0xa97650, 0x8c5c38, 0xb38058, 0x6e4529]
const ROPE_SECTIONS = 24
const RING = at(0.068, 0.004, 0.052)

function cork() {
  const ball = painted(new THREE.IcosahedronGeometry(BALL, 11), GRAINS[0]).translate(0, BALL, 0)
  const { color } = ball.attributes
  const rng = createRng(7)
  const grain = new THREE.Color()
  for (let i = 0; i < color.count; i++) {
    if (i % 3 === 0) grain.set(GRAINS[Math.floor(rng() ** 1.6 * GRAINS.length)])
    color.setXYZ(i, grain.r, grain.g, grain.b)
  }
  return ball
}

function rope() {
  const path = new THREE.CatmullRomCurve3([at(-0.012, 0.016, 0.018), at(-0.02, 0.006, 0.038), at(0.002, 0.004, 0.058), at(0.03, 0.004, 0.056), at(0.055, 0.004, 0.052)])
  const points = path.getSpacedPoints(ROPE_SECTIONS)
  return points.slice(1).map((point, i) => rod(i % 5 === 1 ? FLECK : ROPE, points[i], point, 0.0036, 0.0036, 8))
}

function blade() {
  const outline = new THREE.Shape([[0.011, -0.004], [0.044, -0.004], [0.047, -0.001], [0.044, 0.004], [0.04, 0.0015], [0.036, 0.004], [0.032, 0.001], [0.027, 0.0035], [0.023, 0.0015], [0.019, 0.004], [0.011, 0.004]].map(([x, y]) => new THREE.Vector2(x, y)))
  const bow = new THREE.Shape().absellipse(0, 0, 0.013, 0.012, 0, TAU, false, 0)
  bow.holes.push(new THREE.Path().absellipse(-0.008, 0, 0.003, 0.003, 0, TAU, true, 0))
  return [outline, bow].map((shape) => painted(new THREE.ExtrudeGeometry(shape, { depth: 0.0024, bevelEnabled: false }).rotateX(-Math.PI / 2).rotateY(-0.5).translate(RING.x + 0.018, 0.001, RING.z + 0.008), BRASS))
}

const buildKey = () =>
  merged([
    cork(),
    ...rope(),
    rod(STEEL, at(0.03, 0.004, 0.056), at(0.05, 0.004, 0.053), 0.005, 0.005, 8),
    painted(new THREE.TorusGeometry(0.012, 0.0011, 6, 24).rotateX(Math.PI / 2).translate(RING.x, RING.y, RING.z), STEEL),
    ...blade(),
  ])

let shape: THREE.BufferGeometry | null = null
let material: THREE.Material | null = null

export function createExitKey() {
  shape ??= buildKey()
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  const key = new THREE.Mesh(shape, material)
  key.castShadow = true
  return new THREE.Group().add(key)
}

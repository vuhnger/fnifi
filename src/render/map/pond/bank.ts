import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { ENTRY, POND_CENTER, SHAFT_HALF, SURFACE } from '../../../../shared/map/pond.ts'
import { at, merged, rod, slab } from '../../engine/shapes.ts'
import { LEVEL } from './shell.ts'

const WATERLINE = LEVEL + SURFACE
const RIM = 0.45
const WALL = { half: 17, height: 11, color: 0x3a2c26 }
const WINDOW = { half: 1.5, low: 0.3, high: 1.5, gap: 4.1 }
const [FRAME, DEAD, SHELF, STRAW] = [0x15181a, 0x080b0d, 0x141512, 0x4a3f28]
const TUFTS = 150
const south = POND_CENTER.z + SHAFT_HALF

function drawFacade() {
  const { x } = POND_CENTER
  const { half, low, high, gap } = WINDOW
  const [floor, foot, head] = [WATERLINE + RIM, WATERLINE + low, WATERLINE + high]
  const openings = [-3, -2, -1, 0, 1, 2, 3].map((index) => x + index * gap)
  const frames = openings.flatMap((middle) => [
    slab(FRAME, middle - half, foot, south + 0.02, middle - half + 0.07, head, south + 0.14),
    slab(FRAME, middle + half - 0.07, foot, south + 0.02, middle + half, head, south + 0.14),
    slab(FRAME, middle - 0.5, foot, south + 0.02, middle - 0.45, head, south + 0.12),
    slab(FRAME, middle + 0.45, foot, south + 0.02, middle + 0.5, head, south + 0.12),
    slab(FRAME, middle - half, head - 0.07, south + 0.02, middle + half, head, south + 0.14),
  ])
  const upper = [1, 2].flatMap((storey) => openings.map((middle) => slab(DEAD, middle - half, WATERLINE + storey * 3.6, south + 0.05, middle + half, WATERLINE + storey * 3.6 + 1.9, south + 0.2)))
  const dark = openings.filter((middle) => middle !== x).map((middle) => slab(DEAD, middle - half, foot, south + 0.12, middle + half, head, south + 0.16))
  return [slab(WALL.color, x - WALL.half, floor - 0.2, south + 0.16, x + WALL.half, WATERLINE + WALL.height, south + 0.4), ...frames, ...upper, ...dark]
}

function drawShore() {
  const rng = createRng(77)
  const { x, z } = POND_CENTER
  const [near, far, low, high] = [SHAFT_HALF, SHAFT_HALF + 9, WATERLINE + RIM - 0.1, WATERLINE + RIM]
  const ground = [
    slab(SHELF, x - far, low, z - far, x - near, high, south),
    slab(SHELF, x + near, low, z - far, x + far, high, south),
    slab(SHELF, x - near, low, z - far, x + near, high, z - near),
  ]
  const reeds = Array.from({ length: TUFTS }, () => {
    const side = Math.floor(rng() * 3)
    const [along, aside] = [between(rng, -near, near), near + rng() ** 2 * 3 + 0.1]
    const foot = side === 0 ? at(x + along, high, z - aside) : at(x + (side === 1 ? aside : -aside), high, z + along)
    const lean = rng() * TAU
    const height = between(rng, 0.7, 1.7)
    return rod(STRAW, foot, foot.clone().add(at(Math.cos(lean) * height * 0.2, height, Math.sin(lean) * height * 0.2)), 0.012, 0.003, 3)
  })
  return [...ground, ...reeds]
}

export function createBank() {
  const root = new THREE.Group()
  const { half, low, high } = WINDOW
  const pane = new THREE.PlaneGeometry(half * 2, high - low, 6, 3).rotateY(Math.PI)
  const { position } = pane.attributes
  const colors = Array.from({ length: position.count }, (_, index) => {
    const glow = 0.12 + 0.5 * THREE.MathUtils.smoothstep(position.getY(index), -0.7, 0.7) * (1 - 0.35 * Math.abs(position.getX(index)))
    return [glow, glow * 0.52, glow * 0.2]
  })
  pane.setAttribute('color', new THREE.Float32BufferAttribute(colors.flat(), 3))
  const lit = new THREE.Mesh(pane, new THREE.MeshBasicMaterial({ vertexColors: true }))
  lit.position.set(ENTRY.x, WATERLINE + (low + high) / 2, south + 0.13)
  root.add(new THREE.Mesh(merged([...drawFacade(), ...drawShore()]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })), lit)
  return root
}

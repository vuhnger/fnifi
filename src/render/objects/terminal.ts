import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { createCanvas, createTexture } from '../engine/canvas.ts'
import { at, merged, painted, rod, slab } from '../engine/shapes.ts'

const CREAM = 0x9a9078
const TAN = 0x6b4a31
const UMBER = 0x33241a
const SOOT = 0x151412
const STEEL = 0x6f7275
const WOOD = 0x6d4c31
const CLEAN_WOOD = 0x8d6844
const GLASS = { width: 0.28, height: 0.205, bulge: 0.016 }
const SHELF = { half: 0.36, depth: 0.46, top: 0.745 }
const KEYS = { width: 0.42, depth: 0.17 }

function drawScreen() {
  const { canvas, context } = createCanvas(512, 384)
  const tube = context.createRadialGradient(256, 180, 20, 256, 192, 330)
  tube.addColorStop(0, '#1b2a24')
  tube.addColorStop(1, '#080d0b')
  context.fillStyle = tube
  context.fillRect(0, 0, 512, 384)
  context.fillStyle = '#6fd0a4'
  context.font = '22px monospace'
  const lines = ['SINTRAN III  VSX/500', '', 'ENTER GUEST', 'PASSWORD:', 'OK', '', 'LAST LOGIN 24.12.1984  03:12', 'YOU HAVE NOT LOGGED OUT', '', '@']
  lines.forEach((line, index) => context.fillText(line, 44, 62 + index * 30))
  context.fillRect(60, 316, 13, 20)
  context.fillStyle = '#0005'
  for (let y = 0; y < 384; y += 4) context.fillRect(0, y, 512, 1.5)
  return createTexture(canvas)
}

function drawKeyboard() {
  const { canvas, context } = createCanvas(840, 340)
  const key = (x: number, y: number, width: number, color: string) => {
    context.fillStyle = '#3a342b'
    context.fillRect(x, y, width, 42)
    context.fillStyle = color
    context.beginPath()
    context.roundRect(x + 4, y + 2, width - 8, 34, 9)
    context.fill()
  }
  context.fillStyle = '#b3a88c'
  context.fillRect(0, 0, 840, 340)
  context.fillStyle = '#8a4a22'
  context.fillRect(18, 14, 804, 36)
  context.fillStyle = '#d8ccb0'
  context.font = '700 24px sans-serif'
  context.fillText('ND Norsk Data', 36, 41)
  const rows = [0, 14, 24, 40]
  rows.forEach((shift, row) => {
    for (let index = 0; index < 13; index++) key(30 + shift + index * 42, 76 + row * 48, 42, index === 0 || index === 12 ? '#6b4a31' : '#cfc5aa')
  })
  key(190, 268, 300, '#cfc5aa')
  for (let row = 0; row < 4; row++) for (let index = 0; index < 4; index++) key(644 + index * 42, 76 + row * 48, 42, index === 3 ? '#b4602a' : '#cfc5aa')
  return createTexture(canvas)
}

let materials: { body: THREE.Material; screen: THREE.MeshStandardMaterial; keyboard: THREE.Material } | null = null

function createMaterials() {
  const map = drawScreen()
  return {
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }),
    screen: new THREE.MeshStandardMaterial({ map, roughness: 0.18, emissive: 0xffffff, emissiveMap: map }),
    keyboard: new THREE.MeshStandardMaterial({ map: drawKeyboard(), roughness: 0.6 }),
  }
}

function outline(path: THREE.Path, halfWidth: number, halfHeight: number, bow: number) {
  const corner = halfHeight * 0.2
  path.moveTo(-halfWidth + corner, -halfHeight)
  path.quadraticCurveTo(0, -halfHeight - bow, halfWidth - corner, -halfHeight)
  path.quadraticCurveTo(halfWidth, -halfHeight, halfWidth, -halfHeight + corner)
  path.quadraticCurveTo(halfWidth + bow, 0, halfWidth, halfHeight - corner)
  path.quadraticCurveTo(halfWidth, halfHeight, halfWidth - corner, halfHeight)
  path.quadraticCurveTo(0, halfHeight + bow, -halfWidth + corner, halfHeight)
  path.quadraticCurveTo(-halfWidth, halfHeight, -halfWidth, halfHeight - corner)
  path.quadraticCurveTo(-halfWidth - bow, 0, -halfWidth, -halfHeight + corner)
  path.quadraticCurveTo(-halfWidth, -halfHeight, -halfWidth + corner, -halfHeight)
  return path
}

function frame(color: number, [halfWidth, halfHeight]: readonly [number, number], opening: readonly [number, number], z: number, depth: number) {
  const shape = outline(new THREE.Shape(), halfWidth, halfHeight, 0.006) as THREE.Shape
  shape.holes.push(outline(new THREE.Path(), ...opening, 0.004))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 8 })
  return painted(geometry.translate(0, 0.25, z), color)
}

const box = (color: number, width: number, height: number, depth: number, y: number, z: number, radius: number) => painted(new RoundedBoxGeometry(width, height, depth, 3, radius).translate(0, y, z), color)

function createGlass() {
  const geometry = new THREE.PlaneGeometry(GLASS.width, GLASS.height, 14, 10)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) position.setZ(i, GLASS.bulge * (1 - (position.getX(i) / GLASS.width) ** 2 * 2 - (position.getY(i) / GLASS.height) ** 2 * 2))
  geometry.computeVertexNormals()
  return geometry.translate(0, 0.25, 0.128)
}

const createHousing = () => merged([
  box(CREAM, 0.3, 0.03, 0.27, 0.015, -0.02, 0.012),
  rod(CREAM, at(0, 0.028, -0.02), at(0, 0.11, -0.02), 0.12, 0.09, 24),
  rod(TAN, at(0.1, 0.06, -0.02), at(0.142, 0.06, -0.02), 0.022, 0.02, 16),
  box(CREAM, 0.4, 0.28, 0.27, 0.25, -0.025, 0.022),
  box(CREAM, 0.31, 0.2, 0.09, 0.24, -0.185, 0.02),
  frame(TAN, [0.206, 0.148], [0.166, 0.122], 0.105, 0.07),
  frame(UMBER, [0.176, 0.13], [0.134, 0.097], 0.108, 0.028),
  ...Array.from({ length: 14 }, (_, index) => slab(SOOT, -0.175 + index * 0.0258, 0.3885, -0.15, -0.163 + index * 0.0258, 0.3915, -0.05)),
  ...Array.from({ length: 7 }, (_, index) => slab(SOOT, -0.11, 0.17 + index * 0.02, -0.232, 0.11, 0.178 + index * 0.02, -0.2285)),
  ...[-0.13, -0.09].map((x) => rod(SOOT, at(x, 0.112, 0.18), at(x, 0.112, 0.197), 0.011, 0.01, 14)),
  slab(0xa9a698, 0.082, 0.107, 0.181, 0.15, 0.121, 0.1835),
  slab(0x1d3b66, 0.085, 0.109, 0.183, 0.1, 0.119, 0.1842),
  ...[0, 1, 2].map((loop) => painted(new THREE.TorusGeometry(0.052 + loop * 0.005, 0.0045, 6, 28).rotateY(0.1 * loop).translate(-0.05 + loop * 0.004, 0.12, -0.24 - loop * 0.007), SOOT)),
  slab(SOOT, -0.012, 0.055, -0.262, 0.012, 0.1, -0.24),
])

export function createTerminal() {
  materials ??= createMaterials()
  const group = new THREE.Group()
  const housing = new THREE.Mesh(createHousing(), materials.body)
  housing.castShadow = true
  group.add(housing, new THREE.Mesh(createGlass(), materials.screen))
  return group
}

export function glowScreen(intensity: number) {
  if (materials) materials.screen.emissiveIntensity = intensity
}

function createCoil() {
  const points = Array.from({ length: 121 }, (_, index) => {
    const along = index / 120
    const angle = along * TAU * 15
    return at(0.29 + Math.cos(angle) * 0.011, SHELF.top + 0.02 - Math.sin(along * Math.PI) * 0.36 + along * 0.17, 0.34 - along * 0.32 + Math.sin(angle) * 0.011)
  })
  return painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 240, 0.0035, 5), 0x4b4a46)
}

const createShelf = () => merged([
  slab(WOOD, -SHELF.half, SHELF.top - 0.028, 0, SHELF.half, SHELF.top, SHELF.depth),
  slab(CLEAN_WOOD, -0.15, SHELF.top, 0.02, 0.15, SHELF.top + 0.0008, 0.25),
  ...[-0.27, 0.27].flatMap((x) => [
    slab(STEEL, x - 0.012, SHELF.top - 0.3, 0, x + 0.012, SHELF.top - 0.028, 0.012),
    slab(STEEL, x - 0.012, SHELF.top - 0.04, 0, x + 0.012, SHELF.top - 0.028, 0.38),
    rod(STEEL, at(x, SHELF.top - 0.27, 0.01), at(x, SHELF.top - 0.036, 0.32), 0.008),
  ]),
  slab(CREAM, 0.24, 0.9, 0, 0.34, 1, 0.022),
  ...[0.273, 0.307].map((x) => rod(SOOT, at(x, 0.95, 0.02), at(x, 0.95, 0.0235), 0.006)),
  slab(CREAM, -KEYS.width / 2 - 0.012, SHELF.top, 0.262, KEYS.width / 2 + 0.012, SHELF.top + 0.03, 0.262 + KEYS.depth + 0.012),
  createCoil(),
])

export function createTerminalDesk() {
  materials ??= createMaterials()
  const group = new THREE.Group()
  const keys = new THREE.Mesh(new THREE.PlaneGeometry(KEYS.width, KEYS.depth).rotateX(-Math.PI / 2 + 0.05).translate(0, SHELF.top + 0.036, 0.268 + KEYS.depth / 2), materials.keyboard)
  group.add(new THREE.Mesh(createShelf(), materials.body), keys)
  return group
}

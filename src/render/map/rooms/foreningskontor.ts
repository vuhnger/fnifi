import * as THREE from 'three'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import { MEME_WALL } from '../../../../shared/map/furniture/memes.ts'
import { strings } from '../../../locales/strings.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { type Area, type Pen, INK, fillArea, fillDisc, stainPaper, strokePath, writeRows, writeText } from '../memes/pen.ts'
import { HAND } from '../../engine/fonts.ts'
import { at, getFloorLevel, merged, painted, rod, slab } from '../../engine/shapes.ts'
import { placement } from '../props/props.ts'
import { plate } from '../signs/signs.ts'

const SHEET = 1024
const BANNER: Area = { x: 0, y: 0, width: 1024, height: 288 }
const STAND: Area = { x: 0, y: 292, width: 310, height: 732 }
const LABEL = { width: 340, height: 220 }
const SWATCH = { x: 330, y: 800, size: 64 }
const STEEL = 0x8d9196
const CABLE = 0x101113
const CORD = 0xb9b4a6
const SOCKETS = 0xd5d2c8
const FLAGS = [0x8c2f2a, 0xc9a13b, 0x2e5c78, 0xd9d3c2, 0x3f6b4c]
const LAMP_TILT = 0.7
const SHADES = [STEEL, CABLE, CORD, SOCKETS, ...FLAGS]

const labelArea = (index: number): Area => ({ x: 320 + (index % 2) * 350, y: 300 + Math.floor(index / 2) * 230, ...LABEL })
const createPlate = (width: number, height: number, area: Area) => plate(width, height, [area.x / SHEET, area.y / SHEET, area.width / SHEET, area.height / SHEET])
const drawAt = (pen: Pen, { x, y }: Area, draw: () => void) => {
  pen.save()
  pen.translate(x, y)
  draw()
  pen.restore()
}

function drawBanner(pen: Pen, [name, line]: string[]) {
  fillArea(pen, '#cfc8b4', { ...BANNER, x: 0, y: 0 })
  writeText(pen, name, { x: 40, y: 24, width: 944, height: 160 }, { size: 122, weight: 900, color: '#7c211c', align: 'center' })
  writeText(pen, line, { x: 60, y: 184, width: 904, height: 78 }, { size: 74, font: HAND, weight: 400, color: '#22304a', align: 'center' })
  for (const x of [312, 604, 871]) strokePath(pen, '#7c211c', 5, [x, 164], [x + 1, 164 + (x % 47)])
  stainPaper(pen, 3, BANNER.width, BANNER.height)
}

function drawStand(pen: Pen, [name, ...lines]: string[]) {
  fillArea(pen, '#20382f', { ...STAND, x: 0, y: 0 })
  fillArea(pen, '#d8cfb6', { x: 0, y: 470, width: STAND.width, height: 262 })
  writeText(pen, name, { x: 24, y: 28, width: 262, height: 190 }, { size: 58, weight: 900, color: '#efe7d2' })
  fillDisc(pen, '#efe7d2', 150, 400, 76, 20)
  fillArea(pen, '#efe7d2', { x: 84, y: 290, width: 132, height: 112 }, 14)
  strokePath(pen, '#efe7d2', 13, [216, 312], [252, 318], [248, 362], [212, 372])
  fillDisc(pen, '#1a0f09', 150, 292, 62, 14)
  writeRows(pen, lines, { x: 24, y: 500, width: 262, height: 190 }, { size: 27, color: '#20382f' })
  stainPaper(pen, 5, STAND.width, STAND.height)
}

function drawLabel(pen: Pen, [name, line]: string[], index: number) {
  fillArea(pen, ['#ebe7da', '#e6d98f', '#ebe7da', '#cfdcdd'][index], { x: 0, y: 0, ...LABEL })
  writeText(pen, name, { x: 18, y: 16, width: 304, height: 122 }, { size: 50, weight: 800, align: 'center' })
  writeText(pen, line, { x: 18, y: 140, width: 304, height: 64 }, { size: 42, font: HAND, weight: 400, color: index % 2 ? '#6d1a14' : INK, align: 'center' })
  stainPaper(pen, 11 + index, LABEL.width, LABEL.height)
}

function drawPrints() {
  const { canvas, context } = createCanvas(SHEET, SHEET)
  const { banner, stand, cupboards } = strings.societies
  drawAt(context, BANNER, () => drawBanner(context, banner))
  drawAt(context, STAND, () => drawStand(context, stand))
  cupboards.forEach((lines, index) => drawAt(context, labelArea(index), () => drawLabel(context, lines, index)))
  SHADES.forEach((shade, index) => fillArea(context, new THREE.Color(shade).getStyle(), { x: SWATCH.x + index * SWATCH.size, y: SWATCH.y, width: SWATCH.size, height: SWATCH.size }))
  return createTexture(canvas)
}

function dyeFromSheet(geometry: THREE.BufferGeometry) {
  const { color, uv } = geometry.attributes
  for (let i = 0; i < uv.count; i++) {
    const index = SHADES.indexOf(new THREE.Color().fromBufferAttribute(color, i).getHex())
    uv.setXY(i, (SWATCH.x + (index + 0.5) * SWATCH.size) / SHEET, 1 - (SWATCH.y + SWATCH.size / 2) / SHEET)
  }
  geometry.deleteAttribute('color')
  return geometry
}

function createBanner() {
  const width = 2.75
  const height = 0.77
  const cloth = new THREE.PlaneGeometry(width, height, 40, 8)
  const { position, uv } = cloth.attributes
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i)
    const v = uv.getY(i)
    position.setY(i, position.getY(i) - 0.1 * (1 - (2 * u - 1) ** 2) - 0.05 * u)
    position.setZ(i, 0.03 + (1 - v) * 0.02 * Math.sin(u * 31) + 0.012 * Math.sin(u * 13 + v * 4))
    uv.setY(i, 1 - ((1 - v) * BANNER.height) / SHEET)
  }
  cloth.computeVertexNormals()
  return cloth.rotateY(Math.PI).translate(141.9, 2.62, 9.1)
}

const createStandCloth = () => createPlate(0.85, 1.98, STAND).rotateY(-Math.PI / 2).translate(143.2, 1.07, 7.15)

const createLabels = (cabinets: THREE.Matrix4[]) =>
  cabinets.map((cabinet, index) => createPlate(0.34, 0.22, labelArea(index)).rotateZ([0.05, -0.03, -0.06, 0.02][index]).translate([-0.2, 0.12, 0.18, -0.1][index], 0.66, 0.275).applyMatrix4(cabinet))

const createStandFrame = () => [slab(STEEL, 143.12, 0, 6.7, 143.32, 0.08, 7.6), slab(STEEL, 143.19, 2.05, 6.71, 143.23, 2.09, 7.59), rod(STEEL, at(143.25, 0.05, 7.15), at(143.22, 2.06, 7.15), 0.01)]

function createBunting(from: THREE.Vector3, to: THREE.Vector3, count: number) {
  const hang = (share: number) => from.clone().lerp(to, share).add(at(0, -0.34 * Math.sin(Math.PI * share), 0))
  return Array.from({ length: count }, (_, index) => {
    const [a, b] = [hang(index / count), hang((index + 1) / count)]
    const [left, right] = [a.clone().lerp(b, 0.14), a.clone().lerp(b, 0.86)]
    const tip = a.clone().lerp(b, 0.5 + ((index * 7) % 5) * 0.04).setY(Math.min(a.y, b.y) - 0.25)
    const flag = new THREE.BufferGeometry().setFromPoints([left, tip, right, right, tip, left])
    flag.computeVertexNormals()
    const { normal } = flag.attributes
    for (let i = 0; i < normal.count; i++) normal.setY(i, LAMP_TILT)
    flag.normalizeNormals()
    flag.setAttribute('uv', new THREE.Float32BufferAttribute(12, 2))
    return [rod(CORD, a, b, 0.003, 0.003, 3), painted(flag, FLAGS[(index * 3 + (index >> 2)) % FLAGS.length])]
  }).flat()
}

const createCable = (...points: [x: number, z: number][]) =>
  painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, z]) => at(x, 0.008, z))), points.length * 10, 0.006, 4), CABLE)

const createCables = () => [
  slab(SOCKETS, 141.2, 0, 5.32, 141.62, 0.045, 5.39),
  createCable([143.5, 5.2], [142.9, 5.05], [142.3, 5.6], [141.62, 5.35]),
  createCable([141.2, 5.35], [140.8, 5.75], [140.2, 5.6], [139.9, 6.1], [140.3, 6.9]),
  createCable([141.3, 5.32], [141, 4.9], [141.3, 4.3], [140.8, 3.6], [140.5, 3.2]),
  createCable([141.4, 5.4], [141.5, 6], [142.2, 6.3], [142.9, 6.1], [143.5, 6.5]),
]

function fix(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  return mesh
}

export function buildForeningskontor() {
  const group = new THREE.Group()
  const level = getFloorLevel(MEME_WALL.floor)
  const cabinets = props.filter(({ model, room }) => model === 'cabinet' && room === 'foreningskontoret').map((prop) => placement(prop).premultiply(new THREE.Matrix4().makeTranslation(0, -level, 0)))
  group.position.y = level
  const material = new THREE.MeshStandardMaterial({ map: drawPrints(), roughness: 0.8 })
  group.add(
    fix(merged([createBanner(), createStandCloth(), ...createLabels(cabinets)]), material),
    fix(dyeFromSheet(merged([...createStandFrame(), ...createCables(), ...createBunting(at(135.72, 3.12, 8.4), at(143.55, 3.12, 0.8), 34)])), material),
  )
  return group
}

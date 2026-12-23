import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FLOOR_HEIGHT, WALL_THICKNESS, roomAt, walls } from '../../shared/building.ts'
import { props } from '../../shared/furniture.ts'
import { strings } from '../locales/strings.ts'
import { placement } from './props.ts'
import { canvasOf, plate, textureOf } from './signs.ts'

type Brush = CanvasRenderingContext2D
type Style = keyof typeof strings.posters
type Poster = { style: Style; title: string[]; lines: string[] }
type Look = { height: number; draw: (brush: Brush, poster: Poster, index: number) => void }

const WIDTH = 320
const HEIGHT = 452
const MARGIN = 28
const COLUMNS = 6
const HAND = '"Reenie Beanie", cursive'
const SANS = '"Helvetica Neue", Arial, sans-serif'

const inkBills: [paper: string, ink: string, accent: string][] = [
  ['#7d1717', '#efe2c4', '#d9a441'],
  ['#1f4a66', '#f0ead8', '#e2703a'],
  ['#d8a531', '#1d1b18', '#8f1c14'],
  ['#e8e2d0', '#15171a', '#2b6a4b'],
  ['#2d5a43', '#efe8d2', '#d6b34a'],
  ['#17181b', '#e8e4d8', '#b8322a'],
  ['#c9552f', '#f4ead4', '#1f2f45'],
]

const motifs: ((brush: Brush) => void)[] = [
  (brush) => {
    for (const [y, half] of [[250, 52], [290, 76], [334, 100]]) {
      brush.beginPath()
      brush.moveTo(160, y - 62)
      brush.lineTo(160 + half, y)
      brush.lineTo(160 - half, y)
      brush.fill()
    }
  },
  (brush) => {
    for (let i = 0; i < 5; i++) {
      const x = 42 + i * 50
      const top = 246 + ((i * 17) % 23)
      brush.fillRect(x + 11, top - 34, 12, 40)
      brush.fillRect(x, top, 34, 340 - top)
    }
  },
  (brush) => {
    for (let i = 0; i < 24; i++) {
      brush.save()
      brush.translate(160, 268)
      brush.rotate((i / 24) * Math.PI * 2)
      brush.fillRect(34, -4, i % 2 ? 36 : 54, 8)
      brush.restore()
    }
  },
  (brush) => {
    for (let i = 0; i < 32; i++) if ((i + (i >> 3)) % 2) brush.fillRect(48 + (i % 8) * 28, 224 + (i >> 3) * 28, 28, 28)
  },
  (brush) => {
    for (let i = 0; i < 27; i++) {
      const half = 10 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.4)) * 54
      brush.fillRect(28 + i * 10, 276 - half, 5, half * 2)
    }
  },
]

function writeTitle(brush: Brush, words: string[], size: number, font: string, y: number) {
  return words.reduce((base, word) => {
    let fitted = size
    do brush.font = `${font.replace('$', String(fitted--))}`
    while (brush.measureText(word).width > WIDTH - MARGIN * 2)
    brush.fillText(word, MARGIN, base + fitted * 0.8)
    return base + fitted * 0.98
  }, y)
}

function writeLines(brush: Brush, lines: string[], y: number, step: number) {
  lines.forEach((line, index) => brush.fillText(line, MARGIN, y + index * step, WIDTH - MARGIN * 2))
}

const looks: Record<Style, Look> = {
  bills: {
    height: 0.84,
    draw(brush, { title, lines }, index) {
      const [paper, ink, accent] = inkBills[index % inkBills.length]
      brush.fillStyle = paper
      brush.fillRect(0, 0, WIDTH, HEIGHT)
      brush.fillStyle = accent
      motifs[index % motifs.length](brush)
      brush.fillStyle = ink
      writeTitle(brush, title, 66, `900 $px ${SANS}`, MARGIN)
      brush.font = `600 21px ${SANS}`
      writeLines(brush, lines, HEIGHT - 58, 30)
    },
  },
  sheets: {
    height: 0.42,
    draw(brush, { title, lines }, index) {
      brush.fillStyle = index % 3 === 1 ? '#e9dd9c' : '#e9e7df'
      brush.fillRect(0, 0, WIDTH, HEIGHT)
      brush.fillStyle = '#17191a'
      brush.fillRect(MARGIN, 44, WIDTH - MARGIN * 2, 5)
      const below = writeTitle(brush, title, 58, `700 $px ${SANS}`, 72)
      brush.font = `27px ${index % 2 ? 'Georgia, serif' : SANS}`
      writeLines(brush, lines, below + 58, 42)
      brush.fillRect(MARGIN, HEIGHT - 44, 90, 3)
    },
  },
  missing: {
    height: 0.5,
    draw(brush, { title, lines }, index) {
      brush.fillStyle = '#dfdac8'
      brush.fillRect(0, 0, WIDTH, HEIGHT)
      brush.fillStyle = '#17191a'
      writeTitle(brush, title, 70, `900 $px ${SANS}`, 22)
      brush.fillStyle = '#8c8778'
      brush.fillRect(60, 112, 200, 210)
      brush.fillStyle = '#26241f'
      brush.beginPath()
      brush.ellipse(160 + index * 9, 196, 36 - index * 4, 50 + index * 12, index * 0.12, 0, Math.PI * 2)
      brush.fill()
      brush.fillRect(92, 264, 136, 58)
      brush.fillStyle = '#17191a'
      brush.font = `22px ${SANS}`
      writeLines(brush, lines, 360, 32)
    },
  },
  scraps: {
    height: 0.3,
    draw(brush, { title, lines }, index) {
      brush.fillStyle = ['#d8cfb2', '#c7d3d6', '#dcc3b4'][index % 3]
      brush.fillRect(0, 0, WIDTH, HEIGHT)
      brush.fillStyle = index % 2 ? '#6d1a14' : '#1c2640'
      const below = writeTitle(brush, title, 84, `$px ${HAND}`, 40)
      brush.font = `48px ${HAND}`
      writeLines(brush, lines, below + 60, 52)
    },
  },
}

const posters = Object.entries(strings.posters).flatMap(([style, entries]) => entries.map((entry, index) => ({ ...entry, style: style as Style, index, turn: (index + 0.5) / entries.length })))
  .sort((a, b) => a.turn - b.turn)

function stain(brush: Brush, seed: number) {
  let state = seed + 5
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 40; i++) {
    brush.fillStyle = `rgba(40,30,15,${random() * 0.1})`
    brush.beginPath()
    brush.ellipse(random() * WIDTH, random() * HEIGHT, random() * 40, random() * 26, random() * 3, 0, Math.PI * 2)
    brush.fill()
  }
}

function posterSpots() {
  return walls.flatMap((wall) => {
    const alongX = wall.z1 === wall.z2
    if (wall.kind !== 'plaster' || (!alongX && wall.x1 !== wall.x2)) return []
    if (Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1) < 2.6) return []
    const x = (wall.x1 + wall.x2) / 2
    const z = (wall.z1 + wall.z2) / 2
    if (props.some((prop) => prop.floor === wall.floor && prop.height > 1 && Math.hypot(prop.x - x, prop.z - z) < 1.2)) return []
    return [-1, 1].map((side) => ({ floor: wall.floor, x, z, nx: alongX ? 0 : side, nz: alongX ? side : 0 }))
      .filter((spot) => roomAt(spot.floor, x + spot.nx * 0.4, z + spot.nz * 0.4)?.kind === 'corridor')
  })
}

function posterWalls() {
  const rows = Math.ceil(posters.length / COLUMNS)
  const { canvas, context } = canvasOf(WIDTH * COLUMNS, HEIGHT * rows)
  const spots = posterSpots()
  const gap = WALL_THICKNESS / 2 + 0.006
  const sheets = posters.slice(0, spots.length).map((poster, order) => {
    const column = order % COLUMNS
    const row = Math.floor(order / COLUMNS)
    const { height, draw } = looks[poster.style]
    context.save()
    context.translate(column * WIDTH, row * HEIGHT)
    context.beginPath()
    context.rect(0, 0, WIDTH, HEIGHT)
    context.clip()
    draw(context, poster, poster.index)
    stain(context, order)
    context.restore()
    const { floor, x, z, nx, nz } = spots[Math.floor((order * spots.length) / posters.length)]
    const geometry = plate((height * WIDTH) / HEIGHT, height, [column / COLUMNS, row / rows, 1 / COLUMNS, 1 / rows])
    geometry.rotateZ(((order * 7) % 5) * 0.012 - 0.024)
    geometry.rotateY(Math.atan2(nx, nz))
    return geometry.translate(x + nx * gap, floor * FLOOR_HEIGHT + 1.62, z + nz * gap)
  })
  return new THREE.Mesh(mergeGeometries(sheets), new THREE.MeshStandardMaterial({ map: textureOf(canvas), roughness: 0.75 }))
}

function boards() {
  const group = new THREE.Group()
  const geometry = new THREE.PlaneGeometry(2.9, 1.1)
  props.filter((prop) => prop.model === 'whiteboard').slice(0, strings.whiteboards.length).forEach((prop, index) => {
    const { canvas, context } = canvasOf(1024, 388)
    context.fillStyle = index % 3 === 1 ? 'rgba(150,24,18,0.85)' : 'rgba(24,34,52,0.82)'
    context.font = `84px ${HAND}`
    strings.whiteboards[index].forEach((line, row) => {
      context.save()
      context.translate(70 + ((row * 53 + index * 31) % 120), 96 + row * 84)
      context.rotate(((row * 13 + index * 7) % 5) * 0.012 - 0.024)
      context.fillText(line, 0, 0, 820)
      context.restore()
    })
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: textureOf(canvas), transparent: true, roughness: 0.4, depthWrite: false }))
    mesh.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0.6, 0.02).premultiply(placement(prop)))
    mesh.updateMatrix()
    mesh.matrixAutoUpdate = false
    group.add(mesh)
  })
  return group
}

export function buildNotices() {
  const group = new THREE.Group()
  group.add(posterWalls(), boards())
  return group
}

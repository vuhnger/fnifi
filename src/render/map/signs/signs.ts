import * as THREE from 'three'
import { type Floor, CEILING_HEIGHT, FLOOR_HEIGHT, type Room, WALL_THICKNESS, stairMouth, stairs, walls } from '../../../../shared/map/building.ts'
import { nameFloor } from '../../../../shared/map/shapes.ts'
import { STAGE_DOOR } from '../../../../shared/map/pub.ts'
import { createCanvas, createDrawing, createTexture } from '../../engine/canvas.ts'
import { createExitPicture } from './exitPicture.ts'
import { PLATE_RATIO, plateSpots } from './plateSpots.ts'
import { WAY_SIGN, getCell, createWayPicture, waySpots } from './wayfinding.ts'

export type ExitSign = { floor: Floor; x: number; y: number; z: number }

export function plate(width: number, height: number, cell: [number, number, number, number]) {
  const geometry = new THREE.PlaneGeometry(width, height)
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, cell[0] + uv.getX(i) * cell[2], 1 - cell[1] - cell[3] + uv.getY(i) * cell[3])
  return geometry
}

function facing(sign: THREE.Object3D, floor: number, x: number, y: number, z: number, nx: number, nz: number) {
  sign.position.set(x, floor * FLOOR_HEIGHT + y, z)
  sign.rotation.y = Math.atan2(nx, nz)
  sign.traverse((part) => {
    part.updateMatrix()
    part.matrixAutoUpdate = false
  })
}

const NAME_SIZE = 56
const NAME_WIDTH = 232
const plateFont = (size: number) => `700 ${size}px "Helvetica Neue", Arial, sans-serif`

type Cell = { x: number; y: number; number: string; name: string }

function printPlate(context: CanvasRenderingContext2D, { x, y, number, name }: Cell) {
  context.fillStyle = '#d9d7cd'
  context.fillRect(x, y, 256, 128)
  context.fillStyle = '#1b1d1f'
  context.fillRect(x, y, 256, 34)
  context.fillStyle = '#e9e6da'
  context.font = plateFont(28)
  context.fillText(number, x + 12, y + 27)
  context.fillStyle = '#1b1d1f'
  context.font = plateFont(NAME_SIZE)
  context.font = plateFont(Math.min(NAME_SIZE, (NAME_SIZE * NAME_WIDTH) / context.measureText(name).width))
  context.fillText(name, x + 12, y + 82)
}

function doorPlates() {
  const columns = 4
  const rows = Math.ceil(new Set(plateSpots.map(({ inner }) => inner)).size / columns)
  const { context, texture } = createDrawing(1024, rows * 128)
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.4 })
  const group = new THREE.Group()
  const cells = new Map<Room, Cell>()
  for (const { inner, name, floor, x, y, z, nx, nz, width } of plateSpots) {
    const cell = cells.get(inner) ?? { x: (cells.size % columns) * 256, y: Math.floor(cells.size / columns) * 128, number: inner.number ?? '', name }
    cells.set(inner, cell)
    const mesh = new THREE.Mesh(plate(width, width * PLATE_RATIO, [cell.x / 1024, cell.y / 128 / rows, 1 / columns, 1 / rows]), material)
    facing(mesh, floor, x, y, z, nx, nz)
    group.add(mesh)
  }
  const sheet = [...cells.values()]
  const print = () => sheet.forEach((cell) => printPlate(context, cell))
  print()
  return { group, plates: { context, texture, cells: sheet, print } }
}
export type Plates = ReturnType<typeof doorPlates>['plates']

const createCasing = () => new THREE.MeshStandardMaterial({ color: 0x1c1f20, roughness: 0.6 })

function createRod(y: number, casing: THREE.Material) {
  const rod = new THREE.Mesh(new THREE.BoxGeometry(0.02, CEILING_HEIGHT - y - 0.1, 0.02), casing)
  rod.position.y = (CEILING_HEIGHT - y) / 2 + 0.05
  return rod
}

function exitSigns() {
  const spots: (ExitSign & { alongX: boolean })[] = [
    { floor: 0, x: 92.5, y: 2.72, z: 2.2, alongX: true },
    { floor: 0, x: 86.6, y: 2.72, z: 13.5, alongX: true },
    { floor: 0, x: 45, y: 2.72, z: 15.4, alongX: false },
    { floor: 0, x: 3, y: 2.72, z: 15.4, alongX: false },
    { floor: 0, x: 117.2, y: 2.72, z: 15.4, alongX: false },
    { floor: -1, x: 109.4, y: 2.72, z: 4.6, alongX: true },
    { floor: -1, x: 118.4, y: 2.72, z: 2.8, alongX: false },
    { floor: -1, x: STAGE_DOOR.x, y: 2.62, z: STAGE_DOOR.z + 0.12, alongX: true },
    { floor: 1, x: 44.6, y: 2.72, z: 15.2, alongX: false },
    { floor: 1, x: 98.6, y: 2.72, z: 15.2, alongX: false },
    { floor: 1, x: 1, y: 2.72, z: 14, alongX: false },
    { floor: 1, x: -20.5, y: 2.72, z: 10.6, alongX: false },
    { floor: 2, x: 99.6, y: 2.72, z: 16.6, alongX: false },
    { floor: 2, x: 122.4, y: 2.72, z: 16.6, alongX: false },
  ]
  const picture = createExitPicture()
  const material = new THREE.MeshBasicMaterial({ map: picture.texture })
  material.color.setScalar(1.5)
  const casing = createCasing()
  const boxGeometry = new THREE.BoxGeometry(0.44, 0.23, 0.05)
  const faceGeometry = new THREE.PlaneGeometry(0.4, 0.2)
  const group = new THREE.Group()
  for (const { floor, x, y, z, alongX } of spots) {
    const sign = new THREE.Group()
    const front = new THREE.Mesh(faceGeometry, material)
    front.position.z = 0.027
    const back = new THREE.Mesh(faceGeometry, material)
    back.position.z = -0.027
    back.rotation.y = Math.PI
    sign.add(new THREE.Mesh(boxGeometry, casing), createRod(y, casing), front, back)
    facing(sign, floor, x, y, z, alongX ? 0 : 1, alongX ? 1 : 0)
    group.add(sign)
  }
  return { group, spots, setNight: picture.setNight }
}

function waySigns() {
  const { width, height, y } = WAY_SIGN
  const picture = createWayPicture()
  const material = new THREE.MeshBasicMaterial({ map: picture.texture })
  const casing = createCasing()
  const box = new THREE.BoxGeometry(width + 0.04, height + 0.04, 0.04)
  const group = new THREE.Group()
  for (const { floor, x, z, nx, nz, arrow, isHung } of waySpots) {
    const sign = new THREE.Group()
    const face = new THREE.Mesh(plate(width, height, getCell(arrow)), material)
    face.position.z = 0.022
    sign.add(new THREE.Mesh(box, casing), face)
    if (isHung) {
      for (const side of [-1, 1]) {
        const rod = createRod(y + height / 2 - 0.1, casing)
        rod.position.x = side * width * 0.4
        rod.position.y += height / 2 - 0.1
        sign.add(rod)
      }
    }
    facing(sign, floor, x, y, z, nx, nz)
    group.add(sign)
  }
  return { group, setNight: picture.setNight }
}

function nearestPlaster(floor: Floor, from: { x: number; z: number }) {
  const offset = WALL_THICKNESS / 2 + 0.01
  const found = walls
    .filter((wall) => wall.floor === floor && wall.kind === 'plaster')
    .flatMap((wall) => {
      const alongX = wall.z1 === wall.z2
      const [start, end, at] = alongX ? [wall.x1, wall.x2, from.x] : [wall.z1, wall.z2, from.z]
      const away = alongX ? from.z - wall.z1 : from.x - wall.x1
      if (at < Math.min(start, end) + 0.6 || at > Math.max(start, end) - 0.6 || Math.abs(away) < 0.4) return []
      const side = Math.sign(away)
      return [{ x: alongX ? at : wall.x1 + side * offset, z: alongX ? wall.z1 + side * offset : at, nx: alongX ? 0 : side, nz: alongX ? side : 0, distance: Math.abs(away) }]
    })
  return found.sort((a, b) => a.distance - b.distance).find(({ distance }) => distance < 7)
}

function floorNumbers() {
  const group = new THREE.Group()
  stairs.forEach((stair) => {
    for (const floor of [stair.floor, stair.floor + 1]) {
      const { canvas, context } = createCanvas(256, 256)
      context.fillStyle = 'rgba(20,22,23,0.86)'
      context.font = '900 240px Arial, sans-serif'
      context.textAlign = 'center'
      context.fillText(nameFloor(floor), 128, 212, 250)
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: createTexture(canvas), transparent: true, roughness: 0.8, depthWrite: false }))
      const spot = nearestPlaster(floor, stairMouth(stair, floor, 1.4))
      if (!spot) continue
      facing(mesh, floor, spot.x, 1.9, spot.z, spot.nx, spot.nz)
      group.add(mesh)
    }
  })
  return group
}

export function buildSigns() {
  const group = new THREE.Group()
  const exits = exitSigns()
  const ways = waySigns()
  const { group: doorSigns, plates } = doorPlates()
  group.add(doorSigns, exits.group, ways.group, floorNumbers())
  return { group, exits: exits.spots, plates, setNight: (night: number) => (exits.setNight(night), ways.setNight(night)) }
}

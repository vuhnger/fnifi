import * as THREE from 'three'
import { type Floor, CEILING_HEIGHT, FLOOR_HEIGHT, type Room, WALL_THICKNESS, doors, roomById, stairMouth, stairs, walls } from '../../shared/building.ts'
import { STAGE_DOOR } from '../../shared/pub.ts'
import { strings } from '../locales/strings.ts'

export type ExitSign = { floor: Floor; x: number; y: number; z: number }

export const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, context: canvas.getContext('2d')! }
}
export const textureOf = (canvas: HTMLCanvasElement) => {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function plate(width: number, height: number, cell: [number, number, number, number]) {
  const geometry = new THREE.PlaneGeometry(width, height)
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, cell[0] + uv.getX(i) * cell[2], 1 - cell[1] - cell[3] + uv.getY(i) * cell[3])
  return geometry
}

function facing(mesh: THREE.Mesh, floor: number, x: number, y: number, z: number, nx: number, nz: number) {
  mesh.position.set(x, floor * FLOOR_HEIGHT + y, z)
  mesh.rotation.y = Math.atan2(nx, nz)
  mesh.updateMatrix()
  mesh.matrixAutoUpdate = false
}

export const isPassage = ({ kind }: Room) => kind === 'corridor' || kind === 'lounge'

export const labelled = doors.flatMap((door) => {
  const [a, b] = door.rooms.map((id) => roomById(door.floor, id))
  const [inner, outer] = isPassage(a) ? [b, a] : [a, b]
  if (!isPassage(outer) || inner.kind === 'corridor') return []
  return [{ door, inner, name: (strings.plates as Record<string, string>)[inner.id] ?? inner.name }]
})

function doorPlates() {
  const columns = 4
  const rows = 16
  const { canvas, context } = canvasOf(1024, rows * 128)
  const material = new THREE.MeshStandardMaterial({ map: textureOf(canvas), roughness: 0.4 })
  const group = new THREE.Group()
  const cells = new Map<string, number>()
  for (const { door, inner, name } of labelled) {
    const key = `${inner.floor}${inner.id}`
    let cell = cells.get(key)
    if (cell === undefined) {
      cells.set(key, (cell = cells.size))
      const x = (cell % columns) * 256
      const y = Math.floor(cell / columns) * 128
      context.fillStyle = '#d9d7cd'
      context.fillRect(x, y, 256, 128)
      context.fillStyle = '#1b1d1f'
      context.fillRect(x, y, 256, 40)
      context.fillStyle = '#e9e6da'
      context.font = '600 26px "Helvetica Neue", Arial, sans-serif'
      context.fillText(inner.number ?? '', x + 14, y + 30)
      context.fillStyle = '#1b1d1f'
      context.font = `600 ${name.length > 13 ? 23 : 32}px "Helvetica Neue", Arial, sans-serif`
      context.fillText(name, x + 14, y + 92, 228)
    }
    const area = inner.rects.map((rect) => ({ x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }))[0]
    const side = door.alongX ? Math.sign(door.z - area.z) || 1 : Math.sign(door.x - area.x) || 1
    const offset = door.width / 2 + 0.26
    const gap = WALL_THICKNESS / 2 + 0.012
    const mesh = new THREE.Mesh(plate(0.3, 0.15, [(cell % columns) / columns, Math.floor(cell / columns) / rows, 1 / columns, 1 / rows]), material)
    if (door.alongX) facing(mesh, door.floor, door.x + offset, 1.6, door.z + side * gap, 0, side)
    else facing(mesh, door.floor, door.x + side * gap, 1.6, door.z + offset, side, 0)
    group.add(mesh)
  }
  return group
}

function exitTexture() {
  const { canvas, context } = canvasOf(256, 128)
  context.fillStyle = '#0a7a3c'
  context.fillRect(0, 0, 256, 128)
  context.fillStyle = context.strokeStyle = '#eafff0'
  context.lineWidth = 12
  context.lineCap = context.lineJoin = 'round'
  context.beginPath()
  context.arc(112, 28, 10, 0, Math.PI * 2)
  context.fill()
  const limb = (...points: number[]) => {
    context.beginPath()
    context.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) context.lineTo(points[i], points[i + 1])
    context.stroke()
  }
  limb(104, 46, 92, 74)
  limb(92, 74, 112, 88, 104, 112)
  limb(92, 74, 78, 96, 54, 96)
  limb(104, 48, 124, 62, 140, 54)
  limb(102, 48, 80, 50, 70, 66)
  context.lineWidth = 7
  context.strokeRect(168, 18, 46, 94)
  limb(18, 64, 44, 64)
  limb(30, 52, 18, 64, 30, 76)
  return textureOf(canvas)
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
  ]
  const material = new THREE.MeshBasicMaterial({ map: exitTexture() })
  material.color.setScalar(1.5)
  const casing = new THREE.MeshStandardMaterial({ color: 0x1c1f20, roughness: 0.6 })
  const group = new THREE.Group()
  for (const { floor, x, y, z, alongX } of spots) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.23, 0.05), casing)
    facing(box, floor, x, y, z, alongX ? 0 : 1, alongX ? 1 : 0)
    group.add(box)
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.02, CEILING_HEIGHT - y - 0.1, 0.02), casing)
    facing(rod, floor, x, (CEILING_HEIGHT + y) / 2 + 0.05, z, 0, 1)
    group.add(rod)
    for (const side of [-1, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), material)
      facing(face, floor, x + (alongX ? 0 : side * 0.027), y, z + (alongX ? side * 0.027 : 0), alongX ? 0 : side, alongX ? side : 0)
      group.add(face)
    }
  }
  return { group, spots }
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
      const { canvas, context } = canvasOf(256, 256)
      context.fillStyle = 'rgba(20,22,23,0.86)'
      context.font = '900 240px Arial, sans-serif'
      context.textAlign = 'center'
      context.fillText(floor < 0 ? `U${-floor}` : String(floor + 1), 128, 212, 250)
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: textureOf(canvas), transparent: true, roughness: 0.8, depthWrite: false }))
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
  group.add(doorPlates(), exits.group, floorNumbers())
  return { group, exits: exits.spots }
}

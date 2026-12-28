import { CEILING_HEIGHT, FLOOR_HEIGHT, WALL_THICKNESS, type Room, type Wall, doors, roomAt, roomById, stairAt, walls } from '../../../../shared/map/building.ts'
import { distance } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../../shared/common/rng.ts'
import { strings } from '../../../locales/strings.ts'
import { DRAWINGS, MARKS } from './art.ts'
import { type SurfaceData, createGeometry } from '../../engine/geometry.ts'

export type Mark = { x: number; y: number; z: number; nx: number; nz: number; size: number; mark: number }

const MARKS_PER_SENTENCE = 9
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]]
const BARE_KINDS = new Set<Room['kind']>(['auditorium', 'shaft', 'void'])

function getDensity(room: Room, x: number) {
  if (room.kind === 'nest') return 0.9
  return room.floor === 1 && x < 0 ? 0.3 : 0.11
}

function facingInto(room: Room, wall: Wall) {
  const [x, z] = [(wall.x1 + wall.x2) / 2, (wall.z1 + wall.z2) / 2]
  const normals = wall.z1 === wall.z2 ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]]
  return normals.find(([nx, nz]) => roomAt(wall.floor, x + nx * 0.5, z + nz * 0.5)?.id === room.id)
}

const isBlocked = (wall: Wall, x: number, z: number, size: number) =>
  doors.some((door) => door.floor === wall.floor && distance(door, { x, z }) < door.width / 2 + size / 2 + 0.1) || stairAt(wall.floor, x, z) !== null

function placeScrawls(room: Room, wall: Wall, length: number, rng: Rng): Mark[] {
  const normal = facingInto(room, wall)
  if (!normal) return []
  const [nx, nz] = normal
  const count = Math.floor(length * getDensity(room, (wall.x1 + wall.x2) / 2) + rng())
  return Array.from({ length: count }, (_, index) => {
    const size = between(rng, 0.55, room.kind === 'nest' ? 1.5 : 1.15)
    const along = between(rng, size / 2, length - size / 2) / length
    const x = wall.x1 + (wall.x2 - wall.x1) * along
    const z = wall.z1 + (wall.z2 - wall.z1) * along
    if (isBlocked(wall, x, z, size)) return []
    const y = wall.floor * FLOOR_HEIGHT + Math.min(CEILING_HEIGHT - size / 2 - 0.05, between(rng, 1.0, 2.1))
    const offset = WALL_THICKNESS / 2 + 0.006 + index * 0.0008
    return [{ x: x + nx * offset, y, z: z + nz * offset, nx, nz, size, mark: Math.floor(rng() * DRAWINGS) }]
  }).flat()
}

function scrawlsOn(wall: Wall, rng: Rng) {
  const length = distance({ x: wall.x1, z: wall.z1 }, { x: wall.x2, z: wall.z2 })
  const isStraight = wall.x1 === wall.x2 || wall.z1 === wall.z2
  if (!isStraight || length < 1.8 || (wall.kind !== 'plaster' && wall.kind !== 'partition')) return []
  return wall.rooms
    .flatMap((id) => (id ? [roomById(wall.floor, id)] : []))
    .filter((room) => !BARE_KINDS.has(room.kind))
    .flatMap((room) => placeScrawls(room, wall, length, rng))
}

function withSentence(scrawl: Mark, index: number) {
  const sentence = index / MARKS_PER_SENTENCE
  return Number.isInteger(sentence) && sentence < strings.scrawls.length ? { ...scrawl, mark: DRAWINGS + sentence } : scrawl
}

export function createScrawls() {
  const rng = createRng(2310)
  return walls.flatMap((wall) => scrawlsOn(wall, rng)).map(withSentence)
}

export function createMarks(marks: Mark[]) {
  const cell = 1 / MARKS
  const surface: SurfaceData = { positions: [], normals: [], uvs: [], indices: [] }
  marks.forEach(({ x, y, z, nx, nz, size, mark }, index) => {
    const [column, row] = [mark % MARKS, Math.floor(mark / MARKS)]
    for (const [right, up] of CORNERS) {
      const across = (right - 0.5) * size
      surface.positions.push(x + nz * across, y + (up - 0.5) * size, z - nx * across)
      surface.normals.push(nx, 0, nz)
      surface.uvs.push((column + right) * cell, 1 - (row + 1 - up) * cell)
    }
    surface.indices.push(...[0, 1, 2, 0, 2, 3].map((corner) => index * CORNERS.length + corner))
  })
  return createGeometry(surface)
}

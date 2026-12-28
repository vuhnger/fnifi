import { type Door, type Room, type Wall, WALL_THICKNESS, doors, roomAt, roomById, walls } from '../../../../shared/map/building.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { strings } from '../../../locales/strings.ts'
import { leafKindOf } from '../shell/leaves.ts'
import { hasWaySign } from './wayfinding.ts'

type PlateSpot = { inner: Room; name: string; floor: Door['floor']; x: number; y: number; z: number; nx: number; nz: number; width: number }

const WIDTH = 0.75
export const PLATE_RATIO = 0.5
const BESIDE_HEIGHT = 1.6
const ABOVE_HEIGHT = DOOR_HEIGHT + 0.52
const DOOR_MARGIN = 0.11
const PORTAL_MARGIN = 0.35
const CORNER_MARGIN = 0.04
const PROUD = WALL_THICKNESS / 2 + 0.012

export const isPassage = ({ kind }: Room) => kind === 'corridor' || kind === 'lounge'

export const labelled = doors.flatMap((door) => {
  const [a, b] = door.rooms.map((id) => roomById(door.floor, id))
  const [inner, outer] = isPassage(a) ? [b, a] : [a, b]
  if (!isPassage(outer) || inner.kind === 'corridor') return []
  return [{ door, inner, name: (strings.plates as Record<string, string>)[inner.id] ?? inner.name }]
})

function spanOf({ x1, z1, x2, z2 }: Wall, alongX: boolean) {
  const [a, b, across1, across2] = alongX ? [x1, x2, z1, z2] : [z1, z2, x1, x2]
  return { from: Math.min(a, b), to: Math.max(a, b), low: Math.min(across1, across2), high: Math.max(across1, across2) }
}

function lengthBeside({ floor, x, z, alongX, width }: Door, side: number, facing: number) {
  const [along, across] = alongX ? [x, z] : [z, x]
  const edge = along + (side * width) / 2
  const front = across + facing * WALL_THICKNESS
  const spans = walls.filter((wall) => wall.floor === floor).map((wall) => spanOf(wall, alongX))
  const own = spans.find(({ from, to, low, high }) => low === high && Math.abs(low - across) < 0.01 && from < edge + side * 0.05 && to > edge + side * 0.05)
  if (!own) return 0
  const corners = spans.filter(({ from, to, low, high }) => from === to && low < front && high > front).map(({ from }) => (from - edge) * side - WALL_THICKNESS / 2)
  return Math.min(side > 0 ? own.to - edge : edge - own.from, ...corners.filter((length) => length > -WALL_THICKNESS))
}

function placeFor(door: Door, facing: number) {
  const hasLettering = leafKindOf(door) === 'auditorium'
  const margin = hasLettering ? PORTAL_MARGIN : DOOR_MARGIN
  const besides = [1, -1].map((side) => ({ side, width: Math.min(WIDTH, lengthBeside(door, side, facing) - margin - CORNER_MARGIN) }))
  const beside = besides.find(({ width }) => width === WIDTH) ?? (door.kind === 'lift' ? besides[0] : undefined)
  if (!beside) return hasLettering ? null : { along: 0, y: ABOVE_HEIGHT, width: WIDTH }
  return { along: beside.side * (door.width / 2 + margin + beside.width / 2), y: BESIDE_HEIGHT, width: beside.width }
}

export const plateSpots: PlateSpot[] = labelled.flatMap(({ door, inner, name }) => {
  const { floor, x, z, alongX } = door
  const facing = roomAt(floor, x + (alongX ? 0 : WALL_THICKNESS), z + (alongX ? WALL_THICKNESS : 0))?.id === inner.id ? -1 : 1
  const place = placeFor(door, facing)
  if (!place) return []
  const { along, y, width } = place
  const [nx, nz] = alongX ? [0, facing] : [facing, 0]
  if (y === ABOVE_HEIGHT && hasWaySign(door, nx, nz)) return []
  return [{ inner, name, floor, x: x + (alongX ? along : facing * PROUD), y, z: z + (alongX ? facing * PROUD : along), nx, nz, width }]
})

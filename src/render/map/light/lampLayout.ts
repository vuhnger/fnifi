import { type AreaName, findArea } from '../../../../shared/map/areas.ts'
import { GRADING_HALL, beforeBoard } from '../../../../shared/objectives/grades.ts'
import { CEILING_HEIGHT, FLOOR_HEIGHT, type Floor, type Rect, type Room, isUndergroundRoom, roomAt, rooms, servesFloor, stairs } from '../../../../shared/map/building.ts'

export type LitArea = AreaName | 'archive' | 'underground'
export type LampSpot = { floor: Floor; x: number; y: number; z: number; hung: boolean; bright: boolean; area: LitArea | null; isAtBoard?: boolean }

const SPACING: Partial<Record<Room['kind'], [number, number]>> = {
  corridor: [4.6, 3], toilet: [2.4, 2.4], seminar: [3.4, 3.2], group: [2.4, 2.4], terminal: [3.4, 3.2], office: [3.4, 3.2], print: [3, 3], library: [4, 3.4], auditorium: [4.6, 3], canteen: [4.4, 4.2], kitchen: [3.6, 3], wardrobe: [4, 3], lounge: [3.6, 3.2], nest: [6, 5], technical: [6, 5], storage: [5, 4], archive: [6.8, 3.9],
  lift: [2.2, 2.4], dining: [3.4, 3.6], server: [4.4, 4.6], exam: [3.2, 3.6], lab: [3.4, 4], master: [7, 8],
  garage: [10.8, 10], waste: [9, 10], bunker: [7, 6],
}
const HANGING = new Set<Room['kind']>(['corridor', 'canteen', 'lounge', 'wardrobe'])
const VOID_DROP = 1.4
export const WIRE_LENGTH = 0.42
const BOARD_LAMPS = { away: 2.4, aside: 1.7 }

function isInStairwell(floor: Floor, x: number, z: number) {
  return stairs.some((stair) => servesFloor(stair, floor) && isBeside(stair.rect, x, z))
}

function isBeside(rect: Rect, x: number, z: number) {
  return x > rect.x0 - 0.7 && x < rect.x1 + 0.7 && z > rect.z0 - 0.3 && z < rect.z1 + 0.3
}

function getLitArea(room: Room): LitArea | null {
  if (room.kind === 'archive') return 'archive'
  return isUndergroundRoom(room) ? 'underground' : findArea(room)
}

function createSpot(room: Room, x: number, z: number): LampSpot {
  const isUnderVoid = room.id === 'canteen' && roomAt(room.floor + 1, x, z)?.kind === 'void'
  const isHanging = HANGING.has(room.kind)
  const height = CEILING_HEIGHT + (isUnderVoid ? FLOOR_HEIGHT - VOID_DROP : 0) - (isHanging ? WIRE_LENGTH : 0)
  return { floor: room.floor, x, y: room.floor * FLOOR_HEIGHT + height, z, hung: isHanging && !isUnderVoid, bright: room.kind === 'corridor' || room.kind === 'canteen', area: getLitArea(room) }
}

function placeInArea(room: Room, area: Rect, [gapX, gapZ]: [number, number]) {
  const width = area.x1 - area.x0
  const depth = area.z1 - area.z0
  const columns = Math.max(1, Math.round(width / gapX))
  const rows = room.kind === 'corridor' ? 1 : Math.max(1, Math.round(depth / gapZ))
  const offset = room.id.startsWith('corridor') ? 0.1 : 0
  const spots: LampSpot[] = []
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const x = area.x0 + ((column + 0.5) * width) / columns
      const z = area.z0 + ((row + 0.5) * depth) / rows + offset
      if (!isInStairwell(room.floor, x, z)) spots.push(createSpot(room, x, z))
    }
  }
  return spots
}

const placeInRooms = () =>
  rooms.flatMap((room) => {
    const gaps = SPACING[room.kind]
    return gaps ? room.rects.flatMap((area) => placeInArea(room, area, gaps)) : []
  })

function placeAtBoard() {
  const hall = rooms.find(({ id, floor }) => id === GRADING_HALL.room && floor === GRADING_HALL.floor)!
  return [-BOARD_LAMPS.aside, BOARD_LAMPS.aside].map((aside) => {
    const { x, z } = beforeBoard(BOARD_LAMPS.away, aside)
    return { ...createSpot(hall, x, z), isAtBoard: true }
  })
}

export const placeLamps = () => [...placeInRooms(), ...placeAtBoard()]

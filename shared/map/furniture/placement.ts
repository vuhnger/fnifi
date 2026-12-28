import { type Floor, type Rect, type Room, type Stair, passages, roomAt, servesFloor, stairMouth, stairs, walls, measureWall } from '../building.ts'
import { TABLE_HEIGHT } from '../pub.ts'
import { DOOR_HEIGHT } from '../shapes.ts'

export type PropModel =
  | 'seminarTable'
  | 'chair'
  | 'diningChair'
  | 'roundTable'
  | 'sofa'
  | 'longSofa'
  | 'armChair'
  | 'coffeeTable'
  | 'plant'
  | 'bush'
  | 'trashbag'
  | 'box'
  | 'extinguisher'
  | 'camera'
  | 'clock'
  | 'bookshelf'
  | 'books'
  | 'bin'
  | 'cabinet'
  | 'officeDesk'
  | 'locker'
  | 'machine'
  | 'whiteboard'
  | 'projector'
  | 'screen'
  | 'monitor'
  | 'printer'
  | 'kitchenCounter'
  | 'servingCounter'
  | 'fridge'
  | 'seatRow'
  | 'mattress'
  | 'receptionDesk'
  | 'tree'
  | 'longTable'
  | 'shellChair'
  | 'redChair'
  | 'oakBench'
  | 'barTable'
  | 'barStool'
  | 'lectern'
  | 'board'
  | 'column'
  | 'post'
  | 'eyeCube'
  | 'pubTable'
  | 'fixture'
  | 'keg'
  | 'rack'
  | 'stack'
  | 'tank'
  | 'airUnit'
  | 'toiletBowl'
  | 'stall'
  | 'serverRack'
  | 'examDesk'
  | 'robotArm'
  | 'washbasin'
  | 'hotTub'
  | 'steelCounter'
  | 'potSink'
  | 'range'
  | 'kettle'
  | 'combiOven'
  | 'dishwasher'
  | 'trayTrolley'
  | 'coldRoom'
  | 'extractorHood'
  | 'panRail'
  | 'wallShelf'
  | 'pot'
  | 'floorDrain'
  | 'phone'
  | 'vendingMachine'
  | 'handDryer'
  | 'dumpster'
  | 'skip'
  | 'wreck'
  | 'pillar'

export type Prop = {
  id: number
  model: PropModel
  floor: Floor
  x: number
  y: number
  z: number
  yaw: number
  collider: Rect | null
  height: number
  room: string
}
export type Locker = { id: number; floor: Floor; x: number; z: number; yaw: number }
export type Spot = { floor: Floor; x: number; y: number; z: number; room: string }

const SIZES: Record<PropModel, [width: number, depth: number, height: number, solid: boolean]> = {
  seminarTable: [1.6, 0.7, 0.74, true],
  chair: [0.56, 0.6, 0.9, false],
  diningChair: [0.44, 0.55, 0.9, false],
  roundTable: [1.05, 1.05, 0.76, true],
  sofa: [1.8, 0.8, 0.71, true],
  longSofa: [2.7, 0.9, 0.9, true],
  armChair: [0.8, 0.9, 0.95, true],
  coffeeTable: [0.6, 1.2, 0.39, true],
  plant: [0.5, 0.5, 1.3, true],
  bush: [0.5, 0.5, 0.84, false],
  trashbag: [0.5, 0.45, 0.57, false],
  box: [0.38, 0.5, 0.34, false],
  extinguisher: [0.3, 0.3, 0.66, false],
  camera: [0.2, 0.5, 0.2, false],
  clock: [0.3, 0.05, 0.3, false],
  bookshelf: [2, 0.6, 2.06, true],
  books: [0.55, 0.16, 0.24, false],
  bin: [0.45, 0.45, 0.9, true],
  cabinet: [1.14, 0.5, 1.88, true],
  officeDesk: [2, 0.95, 0.79, true],
  locker: [0.62, 0.55, 2.02, true],
  machine: [1, 0.8, 1.95, true],
  whiteboard: [3, 0.06, 1.2, false],
  projector: [0.4, 0.35, 0.15, false],
  screen: [3.4, 0.05, 2, false],
  monitor: [0.56, 0.2, 0.45, false],
  printer: [0.75, 0.7, 1.15, true],
  kitchenCounter: [2.4, 0.65, 0.92, true],
  servingCounter: [2.4, 0.8, 1.05, true],
  fridge: [0.75, 0.7, 2, true],
  seatRow: [3.2, 0.9, 0.85, true],
  mattress: [0.9, 2, 0.16, false],
  receptionDesk: [2.6, 0.8, 1.05, true],
  tree: [1, 1, 5, false],
  longTable: [4.8, 0.9, 0.75, true],
  shellChair: [0.5, 0.52, 0.86, false],
  redChair: [0.5, 0.52, 0.86, false],
  oakBench: [2, 0.6, 0.45, true],
  barTable: [2.4, 0.5, 1.1, true],
  barStool: [0.36, 0.36, 0.76, false],
  lectern: [1.5, 0.75, 1.08, true],
  board: [7.4, 0.1, 1.9, false],
  column: [0.46, 0.46, 3.2, true],
  post: [0.2, 0.2, 3.2, true],
  pubTable: [0.7, 0.7, TABLE_HEIGHT, true],
  fixture: [0, 0, 0, true],
  keg: [0.42, 0.42, 0.6, true],
  rack: [2, 0.55, 2.1, true],
  stack: [1.2, 0.6, 2.35, true],
  tank: [1.1, 1.1, 2.3, true],
  airUnit: [2.6, 1.1, 2.1, true],
  eyeCube: [2.1, 2.1, 2.8, true],
  serverRack: [0.8, 1, 2.1, true],
  examDesk: [0.7, 0.55, 0.74, true],
  robotArm: [0.5, 0.5, 0.9, false],
  toiletBowl: [0.4, 0.66, 0.8, true],
  stall: [0.95, 1.35, 2.05, true],
  washbasin: [0.6, 0.48, 0.9, true],
  hotTub: [2.2, 2.2, 0.85, true],
  steelCounter: [2.4, 0.7, 0.9, true],
  potSink: [0.9, 0.7, 0.9, true],
  range: [1.2, 0.8, 0.9, true],
  kettle: [0.94, 0.9, 1.1, true],
  combiOven: [0.94, 0.85, 1.85, true],
  dishwasher: [0.74, 0.76, 1.95, true],
  trayTrolley: [0.6, 0.7, 1.75, true],
  coldRoom: [2.9, 0.34, 2.6, true],
  extractorHood: [7.4, 2.1, 1.12, false],
  panRail: [2.2, 0.3, 0.4, false],
  wallShelf: [2.4, 0.36, 0.5, false],
  pot: [0.36, 0.36, 0.3, false],
  floorDrain: [2.4, 0.3, 0.01, false],
  phone: [0.24, 0.22, 0.12, false],
  vendingMachine: [0.9, 0.8, 1.9, true],
  handDryer: [0.27, 0.2, 0.32, false],
  dumpster: [1.37, 0.78, 1.22, true],
  skip: [5.6, 2.3, 2.2, true],
  wreck: [1.8, 4.4, 1.45, true],
  pillar: [0.5, 0.5, 3.2, true],
}

export const props: Prop[] = []
export const lockers: Locker[] = []
export const spots: Spot[] = []

function footprint(model: PropModel, x: number, z: number, yaw: number): Rect {
  const [width, depth] = SIZES[model]
  const turned = Math.abs(Math.sin(yaw)) > 0.7
  const halfX = (turned ? depth : width) / 2
  const halfZ = (turned ? width : depth) / 2
  return { x0: x - halfX, z0: z - halfZ, x1: x + halfX, z1: z + halfZ }
}

export const overlaps = (a: Rect, b: Rect, margin: number) => a.x0 < b.x1 + margin && a.x1 > b.x0 - margin && a.z0 < b.z1 + margin && a.z1 > b.z0 - margin

const entrances = walls
  .filter((wall) => wall.kind === 'entrance')
  .map((wall) => ({ floor: wall.floor, x: (wall.x1 + wall.x2) / 2, z: (wall.z1 + wall.z2) / 2, width: measureWall(wall), alongX: wall.z1 === wall.z2 }))
const doorways = [...passages, ...entrances]

const LANDING = 2
function stairLanding(stair: Stair, floor: Floor): Rect {
  const { rect } = stair
  const mouth = stairMouth(stair, floor, LANDING)
  const clear = stair.axis === 'x' ? { ...rect, x0: rect.x0 - LANDING, x1: rect.x1 + LANDING } : { ...rect, z0: rect.z0 - LANDING, z1: rect.z1 + LANDING }
  if (stair.isSpiral || !stair.isEnclosed) return clear
  return { x0: Math.min(rect.x0, mouth.x), x1: Math.max(rect.x1, mouth.x), z0: Math.min(rect.z0, mouth.z), z1: Math.max(rect.z1, mouth.z) }
}

function isAtDoorway(floor: Floor, area: Rect, margin: number, reach: number) {
  return doorways.some((door) => {
    const along = door.width / 2 + margin
    const [halfX, halfZ] = door.alongX ? [along, reach] : [reach, along]
    return door.floor === floor && overlaps(area, { x0: door.x - halfX, x1: door.x + halfX, z0: door.z - halfZ, z1: door.z + halfZ }, 0)
  })
}

const isAtStairs = (floor: Floor, area: Rect) => stairs.some((stair) => servesFloor(stair, floor) && overlaps(area, stairLanding(stair, floor), 0.1))

const blocksWay = (floor: Floor, area: Rect) => isAtDoorway(floor, area, 0.15, 1.25) || isAtStairs(floor, area)

const coversDoorway = (floor: Floor, area: Rect, y: number, height: number) => height > 0 && y < DOOR_HEIGHT && isAtDoorway(floor, area, 0, 0.25)

const holds = (room: Room, x: number, z: number) => roomAt(room.floor, x, z)?.id === room.id

const INSET = 0.06

function fits(room: Room, area: Rect) {
  return [area.x0 + INSET, area.x1 - INSET].every((x) => [area.z0 + INSET, area.z1 - INSET].every((z) => holds(room, x, z)))
}

function hangs(room: Room, model: PropModel, x: number, z: number, yaw: number) {
  const reach = SIZES[model][0] / 2 - INSET
  return [-reach, reach].every((aside) => holds(room, x + Math.cos(yaw) * aside, z - Math.sin(yaw) * aside))
}

export const backed = (floor: Floor, x: number, z: number) =>
  walls.some((wall) => wall.floor === floor && wall.kind === 'plaster' && wall.z1 === wall.z2 && Math.abs(wall.z1 - z) < 0.7 && x > Math.min(wall.x1, wall.x2) + 0.3 && x < Math.max(wall.x1, wall.x2) - 0.3)

export function place(room: Room, model: PropModel, x: number, z: number, yaw = 0, y = 0, area = footprint(model, x, z, yaw), height = SIZES[model][2]): boolean {
  const solid = SIZES[model][3]
  if (!holds(room, x, z)) return false
  if (y === 0 ? blocksWay(room.floor, area) : coversDoorway(room.floor, area, y, height)) return false
  if (y > 0 ? !hangs(room, model, x, z, yaw) : solid && !fits(room, area)) return false
  if (y === 0 && solid && props.some((other) => other.floor === room.floor && other.collider && overlaps(area, other.collider, 0.02))) return false
  props.push({ id: props.length, model, floor: room.floor, x, y, z, yaw, collider: solid && y === 0 ? area : null, height, room: room.id })
  return true
}

export function spot(room: Room, x: number, z: number, y = 0) {
  if (holds(room, x, z)) spots.push({ floor: room.floor, x, y, z, room: room.id })
}

export function locker(room: Room, x: number, z: number, yaw: number) {
  if (place(room, 'locker', x, z, yaw)) lockers.push({ id: lockers.length, floor: room.floor, x, z, yaw })
}

export const width = (area: Rect) => area.x1 - area.x0
export const depth = (area: Rect) => area.z1 - area.z0
export const middle = (area: Rect) => ({ x: (area.x0 + area.x1) / 2, z: (area.z0 + area.z1) / 2 })

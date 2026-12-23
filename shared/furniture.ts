import { type Floor, type Rect, type Room, MACHINE, NEST, WALL_THICKNESS, doors, roomAt, rooms, servesFloor, stairs, walls } from './building.ts'
import { SCREEN, STAGE_DOOR, TABLE_HEIGHT, pubChairs, pubFixtures, pubLockers, pubPosts, pubSpots, pubTables } from './pub.ts'
import { type Rng, between, createRng, pick } from './rng.ts'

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
  | 'washbasin'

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
  toiletBowl: [0.4, 0.66, 0.8, true],
  stall: [0.95, 1.35, 2.05, true],
  washbasin: [0.6, 0.48, 0.9, true],
}

const STACK_UNITS = 3
const STACK_STEP = 1.23
const STACK_PITCH = 1.7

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

const overlaps = (a: Rect, b: Rect, margin: number) => a.x0 < b.x1 + margin && a.x1 > b.x0 - margin && a.z0 < b.z1 + margin && a.z1 > b.z0 - margin

const entrances = walls
  .filter((wall) => wall.kind === 'entrance')
  .map((wall) => ({ floor: wall.floor, x: (wall.x1 + wall.x2) / 2, z: (wall.z1 + wall.z2) / 2, width: Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1), alongX: wall.z1 === wall.z2 }))
const doorways = [...doors, ...entrances]

function blocksDoor(floor: Floor, area: Rect) {
  const nearDoor = doorways.some((door) => {
    const reach = door.width / 2 + 0.15
    const zone = door.alongX
      ? { x0: door.x - reach, x1: door.x + reach, z0: door.z - 1.25, z1: door.z + 1.25 }
      : { x0: door.x - 1.25, x1: door.x + 1.25, z0: door.z - reach, z1: door.z + reach }
    return door.floor === floor && overlaps(area, zone, 0)
  })
  return nearDoor || stairs.filter((stair) => servesFloor(stair, floor)).some(({ axis, rect }) => overlaps(area, axis === 'x' ? { ...rect, x0: rect.x0 - 2, x1: rect.x1 + 2 } : { ...rect, z0: rect.z0 - 2, z1: rect.z1 + 2 }, 0.1))
}

const holds = (room: Room, x: number, z: number) => roomAt(room.floor, x, z)?.id === room.id

function fits(room: Room, area: Rect) {
  const inset = 0.06
  return [area.x0 + inset, area.x1 - inset].every((x) => [area.z0 + inset, area.z1 - inset].every((z) => holds(room, x, z)))
}

const backed = (floor: Floor, x: number, z: number) =>
  walls.some((wall) => wall.floor === floor && wall.kind === 'plaster' && wall.z1 === wall.z2 && Math.abs(wall.z1 - z) < 0.7 && x > Math.min(wall.x1, wall.x2) + 0.3 && x < Math.max(wall.x1, wall.x2) - 0.3)

function place(room: Room, model: PropModel, x: number, z: number, yaw = 0, y = 0, area = footprint(model, x, z, yaw), height = SIZES[model][2]): boolean {
  const solid = SIZES[model][3]
  if (!holds(room, x, z)) return false
  if (y === 0 && solid) {
    if (!fits(room, area)) return false
    if (blocksDoor(room.floor, area)) return false
    if (props.some((other) => other.floor === room.floor && other.collider && overlaps(area, other.collider, 0.02))) return false
  }
  props.push({ id: props.length, model, floor: room.floor, x, y, z, yaw, collider: solid && y === 0 ? area : null, height, room: room.id })
  return true
}

function spot(room: Room, x: number, z: number, y = 0) {
  if (holds(room, x, z)) spots.push({ floor: room.floor, x, y, z, room: room.id })
}

function locker(room: Room, x: number, z: number, yaw: number) {
  if (place(room, 'locker', x, z, yaw)) lockers.push({ id: lockers.length, floor: room.floor, x, z, yaw })
}

const width = (area: Rect) => area.x1 - area.x0
const depth = (area: Rect) => area.z1 - area.z0
const middle = (area: Rect) => ({ x: (area.x0 + area.x1) / 2, z: (area.z0 + area.z1) / 2 })

function corners(room: Room, area: Rect, rng: Rng) {
  const inset = 0.45
  const options = [
    [area.x0 + inset, area.z0 + inset],
    [area.x1 - inset, area.z0 + inset],
    [area.x0 + inset, area.z1 - inset],
    [area.x1 - inset, area.z1 - inset],
  ]
  const [x, z] = pick(rng, options)
  const [bx, bz] = pick(rng, options)
  if (place(room, 'bin', x, z, 0)) spot(room, x, z, 0.91)
  if (bx !== x || bz !== z) place(room, 'bush', bx, bz, rng() * 6)
}

function seminar(room: Room, area: Rect, rng: Rng) {
  const center = middle(area)
  place(room, 'whiteboard', center.x, area.z0 + 0.14, 0, 1)
  place(room, 'projector', center.x, area.z0 + depth(area) * 0.4, 0, 2.75)
  const desk = { x: area.x0 + 1.5, z: area.z0 + 1.6 }
  if (place(room, 'seminarTable', desk.x, desk.z, 0)) {
    place(room, 'monitor', desk.x, desk.z, Math.PI, 0.74)
    spot(room, desk.x + 0.55, desk.z, 0.74)
  }
  const columns = Math.floor((width(area) - 1.5) / 1.75)
  const start = center.x - ((columns - 1) * 1.62) / 2
  for (let z = area.z0 + 3.6; z < area.z1 - 1.5; z += 1.85) {
    for (let column = 0; column < columns; column++) {
      if (columns > 3 && column === Math.floor(columns / 2)) continue
      const x = start + column * 1.62
      if (rng() < 0.08) continue
      if (!place(room, 'seminarTable', x, z, 0)) continue
      for (const side of [-0.4, 0.4]) if (rng() < 0.85) place(room, 'chair', x + side + between(rng, -0.05, 0.05), z + between(rng, 0.45, 0.75), Math.PI + between(rng, -0.4, 0.4))
      if (rng() < 0.45) spot(room, x + between(rng, -0.6, 0.6), z, 0.74)
      if (rng() < 0.22) spot(room, x + between(rng, -0.6, 0.6), z + 0.95)
    }
  }
  corners(room, area, rng)
  locker(room, area.x1 - 0.42, area.z0 + 0.9, -Math.PI / 2)
}

function terminalRoom(room: Room, area: Rect, rng: Rng) {
  const rows = depth(area) > 9 ? 4 : 2
  for (let row = 0; row < rows; row++) {
    const z = area.z0 + 1.7 + (row * (depth(area) - 3.4)) / Math.max(1, rows - 1)
    for (let x = area.x0 + 1.6; x < area.x1 - 1.5; x += 1.62) {
      if (Math.abs(x - middle(area).x) < 0.8) continue
      if (!place(room, 'seminarTable', x, z, 0)) continue
      place(room, 'monitor', x - 0.2, z - 0.1, Math.PI, 0.74)
      place(room, 'chair', x + between(rng, -0.2, 0.2), z + 0.6, Math.PI + between(rng, -0.7, 0.7))
      if (rng() < 0.4) spot(room, x + 0.5, z + 0.1, 0.74)
      if (rng() < 0.15) spot(room, x, z + 1.05)
    }
  }
  corners(room, area, rng)
  locker(room, area.x0 + 0.42, area.z1 - 0.6, Math.PI / 2)
}

function groupRoom(room: Room, area: Rect, rng: Rng) {
  const center = middle(area)
  const turned = depth(area) > width(area)
  const yaw = turned ? Math.PI / 2 : 0
  place(room, 'seminarTable', center.x, center.z - 0.1, yaw)
  for (const [along, across] of [
    [-0.4, 0.65],
    [0.4, 0.65],
    [-0.4, -0.65],
    [0.4, -0.65],
  ])
    place(room, 'diningChair', center.x + (turned ? across : along), center.z - 0.1 + (turned ? along : across), (turned ? (across > 0 ? -Math.PI / 2 : Math.PI / 2) : across > 0 ? Math.PI : 0) + between(rng, -0.4, 0.4))
  spot(room, center.x + 0.1, center.z, 0.74)
  spot(room, area.x0 + 0.5, area.z0 + 0.5)
  place(room, 'screen', center.x, area.z0 + 0.13, 0, 0.8)
}

function longTable(room: Room, rng: Rng, chair: PropModel, x: number, z: number, missing: number) {
  if (!place(room, 'longTable', x, z, Math.PI / 2)) return
  for (const side of [-1, 1]) {
    for (let seat = 0; seat < 6; seat++) {
      if (rng() < missing) continue
      place(room, chair, x + side * between(rng, 0.62, 0.82), z - 2 + seat * 0.8, -side * (Math.PI / 2) + between(rng, -0.35, 0.35))
    }
  }
}

function lounge(room: Room, area: Rect, rng: Rng) {
  const center = middle(area)
  if (width(area) < 3) {
    place(room, 'kitchenCounter', center.x, area.z0 + 0.5, 0)
    place(room, 'armChair', center.x, area.z0 + 3, Math.PI)
    spot(room, center.x + 0.5, area.z0 + 0.5, 0.93)
    place(room, 'armChair', area.x0 + 0.6, area.z0 + 8.4, Math.PI / 2)
    place(room, 'plant', area.x0 + 0.5, area.z0 + 9.6, 1)
    spot(room, area.x0 + 0.5, area.z0 + 5)
    return
  }
  place(room, 'coffeeTable', center.x, center.z, Math.PI / 2)
  place(room, 'sofa', center.x, center.z - 1.25, 0)
  place(room, 'armChair', center.x - 1.5, center.z + 0.2, Math.PI / 2)
  place(room, 'plant', area.x0 + 0.5, area.z0 + 0.5, rng() * 6)
  place(room, 'plant', area.x1 - 0.5, area.z0 + 0.5, rng() * 6)
  spot(room, center.x + 0.2, center.z, 0.39)
  spot(room, center.x + 1.6, center.z + 0.8)
}

function library(room: Room, rng: Rng) {
  const [stacks, study, , reading] = room.rects
  for (let x = stacks.x0 + 3.2; x < stacks.x1 - 2; x += 2.5) {
    for (const z of [stacks.z0 + 1.6, stacks.z0 + 3.62]) place(room, 'bookshelf', x, z, Math.PI / 2)
    if (rng() < 0.6) spot(room, x + 1.2, stacks.z0 + between(rng, 0.8, 4.4))
  }
  for (const area of [study, reading]) {
    for (let x = area.x0 + 1.6; x < area.x1 - 1.4; x += 3.3) {
      const z = area.z0 + 2.2
      if (!place(room, 'roundTable', x, z)) continue
      for (let seat = 0; seat < 3; seat++) {
        const angle = seat * 2.1 + rng()
        place(room, 'diningChair', x + Math.sin(angle) * 0.85, z + Math.cos(angle) * 0.85, angle + Math.PI)
      }
      place(room, 'books', x - 0.2, z - 0.1, rng() * 3, 0.76)
      spot(room, x + 0.3, z + 0.15, 0.76)
    }
  }
  place(room, 'longSofa', study.x0 + 2.4, study.z0 + 0.6, 0)
  spot(room, study.x0 + 4.2, study.z0 + 0.6)
  locker(room, reading.x1 - 0.42, reading.z0 + 0.9, -Math.PI / 2)
  locker(room, reading.x1 - 0.42, reading.z0 + 1.55, -Math.PI / 2)
}

function auditorium(room: Room, rng: Rng) {
  const [area] = room.rects
  const center = middle(area)
  place(room, 'board', 73.2, -8.86, 0.276, 0.85)
  for (let row = 0; row < 6; row++) {
    for (const column of [-1.5, -0.5, 0.5, 1.5]) {
      const x = center.x + column * 3.25 + Math.sign(column) * 0.7
      const z = -4.4 + row * 1.6
      place(room, 'seatRow', x, z, 0)
      if (rng() < 0.3) spot(room, x + between(rng, -1.2, 1.2), z + 0.85)
    }
  }
  place(room, 'lectern', center.x - 5, -6.2, 0)
  spot(room, center.x - 4.6, -6.2, 1.09)
  locker(room, area.x0 + 0.42, 4.6, Math.PI / 2)
}

function canteen(room: Room, rng: Rng) {
  const [area] = room.rects
  for (let x = area.x0 + 3.9; x < area.x1 - 1.4; x += 2.7) {
    for (const z of [area.z0 + 4.2, area.z0 + 10.4]) {
      longTable(room, rng, 'shellChair', x, z, 0.22)
      for (const along of [-1.7, 0.4]) if (rng() < 0.5) spot(room, x + between(rng, -0.2, 0.2), z + along, 0.76)
      if (rng() < 0.35) spot(room, x + 1.3, z + between(rng, -2, 2))
    }
  }
  for (let x = area.x0 + 4; x < area.x1 - 2; x += 3.6) {
    if (!place(room, 'barTable', x, area.z1 - 0.75)) continue
    for (const side of [-0.7, 0.1, 0.8]) place(room, 'barStool', x + side, area.z1 - 1.3)
  }
  place(room, 'machine', MACHINE.x, MACHINE.z, MACHINE.yaw)
  place(room, 'bin', MACHINE.x, MACHINE.z - 1.1)
  place(room, 'trashbag', MACHINE.x + 0.1, MACHINE.z + 0.95, 1)
  place(room, 'plant', area.x1 - 0.6, area.z1 - 0.6, 1)
  locker(room, area.x0 + 2.6, area.z0 + 0.42, 0)
  const lobby = room.rects[1]
  place(room, 'oakBench', lobby.x0 + 2.2, lobby.z1 - 0.5, Math.PI)
  spot(room, lobby.x0 + 3.8, lobby.z1 - 0.6)
}

function kitchen(room: Room) {
  const [area, , , scullery] = room.rects
  for (let x = area.x0 + 1.6; x < area.x0 + 5.6; x += 2.42) place(room, 'kitchenCounter', x, area.z1 - 0.45, Math.PI)
  for (let x = area.x0 + 2.4; x < area.x1 - 3; x += 2.42) place(room, 'servingCounter', x, area.z0 + 3, 0)
  for (let x = area.x0 + 2; x < area.x1 - 2; x += 2.42) place(room, 'kitchenCounter', x, area.z0 + 0.45, 0)
  place(room, 'fridge', area.x1 - 0.5, area.z0 + 1.4, -Math.PI / 2)
  place(room, 'fridge', area.x1 - 0.5, area.z0 + 2.2, -Math.PI / 2)
  place(room, 'servingCounter', scullery.x0 + 2, scullery.z1 - 0.55, Math.PI)
  place(room, 'servingCounter', scullery.x0 + 4.5, scullery.z1 - 0.55, Math.PI)
  spot(room, area.x0 + 3, area.z0 + 3, 1.06)
  spot(room, area.x0 + 2.4, area.z1 - 0.45, 0.93)
  spot(room, scullery.x0 + 4.2, scullery.z1 - 0.55, 1.06)
  spot(room, area.x1 - 0.8, area.z0 + 3.4)
  locker(room, area.x0 + 0.42, area.z0 + 3, Math.PI / 2)
}

function wardrobe(room: Room) {
  const [area] = room.rects
  for (let z = area.z0 + 0.8; z < area.z1 - 0.6; z += 0.64) locker(room, area.x0 + 0.42, z, Math.PI / 2)
  place(room, 'sofa', area.x1 - 0.55, area.z0 + 2, -Math.PI / 2)
  spot(room, area.x1 - 0.5, area.z0 + 3.4)
  spot(room, area.x1 - 0.7, area.z1 - 0.8)
}

function toilet(room: Room, area: Rect, rng: Rng) {
  if (Math.min(width(area), depth(area)) < 3) {
    place(room, 'toiletBowl', area.x1 - 0.45, area.z0 + 0.45, 0)
    place(room, 'washbasin', area.x0 + 0.34, area.z0 + 1.1, Math.PI / 2)
    if (rng() < 0.5) spot(room, area.x0 + 0.35, area.z0 + 0.4)
    return
  }
  for (let x = area.x0 + 0.6; x < area.x1 - 0.5; x += 0.97) place(room, 'stall', x, area.z0 + 0.78, 0)
  for (let z = area.z0 + 2.2; z < area.z1 - 0.4; z += 0.85) place(room, 'washbasin', area.x0 + 0.34, z, Math.PI / 2)
  place(room, 'bin', area.x1 - 0.4, area.z1 - 0.4)
  spot(room, area.x1 - 0.5, area.z0 + 1.9)
}

function office(room: Room, area: Rect, rng: Rng) {
  for (let x = Math.min(area.x0 + 2, middle(area).x); x < area.x1 - 1; x += 3.4) {
    for (const z of [area.z0 + 0.9, area.z0 + 4.4]) {
      if (z > area.z1 - 2 || !place(room, 'officeDesk', x, z, 0)) continue
      place(room, 'monitor', x, z - 0.1, Math.PI, 0.79)
      place(room, 'chair', x + between(rng, -0.3, 0.3), z + 0.85, Math.PI + between(rng, -0.8, 0.8))
      if (rng() < 0.6) spot(room, x + 0.7, z + 0.1, 0.79)
    }
  }
  place(room, 'cabinet', area.x1 - 0.4, area.z0 + 2.2, -Math.PI / 2)
  place(room, 'clock', area.x0 + 1.4, area.z0 + 0.1, 0, 2.3)
  locker(room, area.x1 - 0.42, area.z1 - 2.3, -Math.PI / 2)
  corners(room, area, rng)
}

function reception(room: Room) {
  const [area] = room.rects
  place(room, 'receptionDesk', area.x0 + 2.4, area.z1 - 1.5, Math.PI)
  place(room, 'monitor', area.x0 + 2, area.z1 - 1.5, 0, 1.05)
  place(room, 'cabinet', area.x0 + 1.2, area.z0 + 0.4, 0)
  place(room, 'cabinet', area.x0 + 2.4, area.z0 + 0.4, 0)
  place(room, 'chair', area.x0 + 2.4, area.z1 - 2.4, 0.4)
  spot(room, area.x0 + 3.2, area.z1 - 1.5, 1.06)
  spot(room, area.x0 + 0.6, area.z1 - 0.6)
  locker(room, area.x0 + 4.2, area.z0 + 0.42, 0)
}

function copyRoom(room: Room) {
  const [area] = room.rects
  place(room, 'printer', area.x0 + 0.6, area.z0 + 1.6, Math.PI / 2)
  place(room, 'printer', area.x0 + 0.6, area.z0 + 2.7, Math.PI / 2)
  place(room, 'cabinet', area.x1 - 1, area.z0 + 0.4, 0)
  for (let i = 0; i < 4; i++) place(room, 'box', area.x1 - 0.4, area.z0 + 1 + i * 0.5, i * 0.3)
  spot(room, area.x0 + 0.6, area.z0 + 3.6)
  locker(room, area.x0 + 2.4, area.z0 + 0.42, 0)
}

function corridor(room: Room) {
  if (room.id === 'corridor0' || room.id === 'corridor1') {
    const [area] = room.rects
    const northern = area.z0 + 0.45
    const southern = area.z1 - (room.floor === 0 ? 0.62 : 0.42)
    for (let x = area.x0 + 5; x < area.x1 - 6; x += 17) {
      place(room, 'oakBench', x, southern, Math.PI)
      spot(room, x + 1.8, southern)
      place(room, 'plant', x + 3.6, southern, x)
      for (const offset of [5, 6.4, 7.8]) {
        if (!backed(room.floor, x + offset, area.z0) || !place(room, 'bin', x + offset, northern)) continue
        spot(room, x + offset + 0.6, northern - 0.05)
        break
      }
      for (const offset of [9, 9.64, 11.5, 12.14]) if (backed(room.floor, x + offset, area.z0)) locker(room, x + offset, northern, 0)
      if (backed(room.floor, x + 10.4, area.z0)) place(room, 'extinguisher', x + 10.4, northern - 0.2, 0, 0.9)
      if (backed(room.floor, x + 1, area.z0)) place(room, 'camera', x + 1, northern - 0.1, 0, 2.7)
    }
    for (let x = area.x0 + 1.4; x < area.x1 - 1; x += 7.2) {
      const branches = [-0.9, 0, 0.9].some((side) => roomAt(room.floor, x + side, area.z1 + 0.6)?.kind === 'corridor')
      if (!branches) place(room, room.floor === 0 ? 'column' : 'post', x, southern)
    }
    return
  }
  const [area] = room.rects
  if (room.id === 'west') {
    const hall = room.rects[1]
    place(room, 'sofa', hall.x0 + 0.55, hall.z0 + 3.4, Math.PI / 2)
    place(room, 'plant', hall.x0 + 0.5, hall.z0 + 5, 2)
    spot(room, hall.x0 + 0.5, hall.z0 + 5.6)
    spot(room, area.x1 - 5, area.z0 + 0.4)
    locker(room, area.x0 + 12.6, area.z0 + 0.42, 0)
  }
  if (room.id === 'knhBridge' || room.id === 'cross') {
    spot(room, area.x0 + 0.5, area.z0 + 3)
    spot(room, area.x1 - 0.5, middle(area).z + 4)
  }
  if (room.id === 'entrance') {
    place(room, 'plant', area.x0 + 0.8, area.z0 + 0.7, 0)
    place(room, 'plant', area.x1 - 0.8, area.z0 + 0.7, 2)
    place(room, 'oakBench', area.x0 + 0.65, area.z0 + 5.5, Math.PI / 2)
    place(room, 'eyeCube', area.x1 - 3.4, area.z0 + 7.5)
    for (const x of [area.x0 + 3.6, area.x1 - 3.6]) place(room, 'column', x, area.z1 - 0.5)
    spot(room, area.x0 + 0.8, area.z0 + 6.9)
  }
}

function mezzanine(room: Room, rng: Rng) {
  const [area, south] = room.rects
  for (const [x, z] of [
    [area.x0 + 1.6, area.z0 + 3.4],
    [area.x0 + 5.6, area.z0 + 9.4],
  ]) {
    longTable(room, rng, 'redChair', x, z, 0.25)
    for (const along of [-1.4, 1]) spot(room, x + 0.1, z + along, 0.76)
  }
  place(room, 'sofa', area.x0 + 0.6, area.z0 + 11, Math.PI / 2)
  place(room, 'plant', area.x0 + 0.5, area.z0 + 9.6, 0)
  spot(room, south.x1 - 0.6, south.z1 - 0.5)
  spot(room, area.x1 - 0.7, area.z0 + 0.7)
  locker(room, area.x0 + 4.2, area.z0 + 0.42, 0)
}

function pub(room: Room) {
  for (const { area, height } of pubFixtures) place(room, 'fixture', middle(area).x, middle(area).z, 0, 0, area, height)
  for (const { x, z } of [SCREEN, STAGE_DOOR]) place(room, 'fixture', x, z, 0, 1)
  for (const { x, z } of pubPosts) place(room, 'post', x, z)
  for (const { x, z } of pubTables) place(room, 'pubTable', x, z)
  for (const { x, z, yaw } of pubChairs) place(room, 'shellChair', x, z, yaw)
  for (const { x, z, yaw } of pubLockers) locker(room, x, z, yaw)
  for (const { x, z, y } of pubSpots) spot(room, x, z, y)
}

function storageBay(room: Room, x: number, z: number, rng: Rng) {
  if (rng() < 0.85) place(room, 'rack', x, z)
  else for (let i = 0; i < 3; i++) place(room, 'box', x - 0.5 + i * 0.5, z, i)
  if (rng() < 0.35) spot(room, x + between(rng, -0.8, 0.8), z + 1)
}

function kegRow(room: Room, x: number, z: number, rng: Rng) {
  for (let i = 0; i < 4; i++) if (rng() < 0.8) place(room, 'keg', x - 0.8 + i * 0.45, z)
}

function storage(room: Room, rng: Rng) {
  for (const area of room.rects) {
    for (let x = area.x0 + 1.9; x < area.x1 - 1; x += 2.1) {
      for (let z = area.z0 + 0.4; z < area.z1 - 2; z += 2.1) storageBay(room, x, z, rng)
      if (room.id === 'beerStore') kegRow(room, x, area.z1 - 0.35, rng)
    }
    locker(room, area.x0 + 0.42, area.z1 - 0.7, Math.PI / 2)
    place(room, 'trashbag', area.x1 - 0.5, area.z1 - 0.5, rng() * 6)
    spot(room, area.x1 - 0.6, area.z1 - 1.1)
  }
}

function stackRow(room: Room, x: number, z0: number, rng: Rng) {
  const gap = rng() < 0.45 ? Math.floor(rng() * STACK_UNITS) : -1
  for (let unit = 0; unit < STACK_UNITS; unit++) {
    const z = z0 + (unit + 0.5) * STACK_STEP
    if (unit !== gap) place(room, 'stack', x, z, Math.PI / 2)
    else if (rng() < 0.5) locker(room, x, z, Math.PI / 2)
  }
  if (rng() < 0.3) spot(room, x + STACK_PITCH / 2, z0 + between(rng, 0.4, STACK_UNITS * STACK_STEP - 0.4))
}

function readingNook(room: Room, x: number, z: number, rng: Rng) {
  place(room, 'roundTable', x, z)
  place(room, 'diningChair', x + 0.9, z + 0.3, rng() * 6)
  place(room, 'books', x - 0.2, z - 0.1, rng() * 3, 0.76)
  spot(room, x + 0.3, z + 0.15, 0.76)
}

function archive(room: Room, area: Rect, rng: Rng) {
  const bank = STACK_UNITS * STACK_STEP
  for (const [side, z0] of [area.z0 + 1.45, area.z1 - 1.35 - bank].entries()) {
    for (let x = area.x0 + 2.2, row = side * 3; x < area.x1 - 1.6; x += STACK_PITCH, row++) {
      if (row % 7 === 5) readingNook(room, x, z0 + bank / 2, rng)
      else stackRow(room, x, z0, rng)
    }
  }
  for (const z of [area.z0 + 3.4, area.z1 - 2.4]) {
    locker(room, area.x0 + 0.42, z, Math.PI / 2)
    locker(room, area.x1 - 0.42, z, -Math.PI / 2)
  }
}

function technical(room: Room, area: Rect) {
  const model = room.id === 'plant' ? 'tank' : 'airUnit'
  const step = model === 'tank' ? 1.4 : 3
  for (let x = area.x0 + 1.7; x < area.x1 - 0.7; x += step) for (const z of [area.z0 + 2.6, area.z1 - 0.7]) place(room, model, x, z)
  locker(room, area.x1 - 0.42, area.z0 + 1.2, -Math.PI / 2)
  spot(room, area.x0 + 0.5, area.z1 - 1.6)
  spot(room, area.x1 - 0.6, area.z0 + 4)
}

function culvert(room: Room, area: Rect) {
  for (const x of [area.x0 + 5, area.x0 + 14, area.x1 - 6]) {
    place(room, 'trashbag', x, area.z0 + 0.4, x)
    place(room, 'box', x + 0.7, area.z0 + 0.4, x)
    spot(room, x + 1.4, area.z0 + 0.4)
  }
  locker(room, area.x0 + 0.42, middle(area).z, Math.PI / 2)
  locker(room, area.x1 - 0.42, area.z0 + 0.6, -Math.PI / 2)
}

function nest(room: Room) {
  const [area] = room.rects
  place(room, 'mattress', NEST.x, NEST.z, 0.12)
  for (let i = 0; i < 6; i++) place(room, 'trashbag', area.x0 + 0.5 + (i % 2) * 0.5, area.z1 - 0.6 - i * 0.55, i * 1.3)
  for (let i = 0; i < 5; i++) place(room, 'box', area.x1 - 0.5, area.z0 + 0.6 + i * 0.62, i * 0.7)
  spot(room, area.x0 + 5.2, area.z0 + 3.8)
}

function furnish(room: Room) {
  let hash = 7
  for (const letter of room.id) hash = Math.imul(hash, 31) + letter.charCodeAt(0)
  const rng = createRng(hash)
  const [area] = room.rects
  const layouts: Partial<Record<Room['kind'], () => void>> = {
    seminar: () => (depth(area) > 6 ? seminar(room, area, rng) : terminalRoom(room, area, rng)),
    terminal: () => terminalRoom(room, area, rng),
    group: () => groupRoom(room, area, rng),
    lounge: () => (room.id === 'mezzanine' ? mezzanine(room, rng) : lounge(room, area, rng)),
    library: () => library(room, rng),
    auditorium: () => auditorium(room, rng),
    canteen: () => canteen(room, rng),
    kitchen: () => kitchen(room),
    wardrobe: () => wardrobe(room),
    office: () => (room.id === 'reception' ? reception(room) : office(room, area, rng)),
    print: () => copyRoom(room),
    corridor: () => (room.id === 'culvert' ? culvert(room, area) : corridor(room)),
    pub: () => pub(room),
    storage: () => storage(room, rng),
    technical: () => technical(room, area),
    archive: () => archive(room, area, rng),
    nest: () => nest(room),
    toilet: () => toilet(room, area, rng),
  }
  layouts[room.kind]?.()
}

rooms.forEach(furnish)

const inside = (value: number, a: number, b: number, margin: number) => value > Math.min(a, b) - margin && value < Math.max(a, b) + margin

for (let i = spots.length - 1; i >= 0; i--) {
  const { floor, x, y, z } = spots[i]
  const buried = y === 0 && props.some((prop) => prop.floor === floor && prop.collider && overlaps({ x0: x, x1: x, z0: z, z1: z }, prop.collider, 0.08))
  const walled = walls.some((wall) => wall.floor === floor && inside(x, wall.x1, wall.x2, WALL_THICKNESS) && inside(z, wall.z1, wall.z2, WALL_THICKNESS) && (wall.x1 === wall.x2 || wall.z1 === wall.z2))
  if (buried || walled) spots.splice(i, 1)
}

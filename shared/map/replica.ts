import { type Rng, createRng, pick, shuffled } from '../common/rng.ts'
import { type Point, NORTH, clamp, distance } from '../common/math.ts'
import { type Segment, findArea, crosses, crossesRect, pushFromRect, pushFromSegment, touches } from './collision.ts'
import { type Links, type Plan, type PlanRoom, MOST_COLUMNS, MOST_ROWS, drawPlan, eastEdge, linkCells, southEdge, spread } from './replicaPlan.ts'
import { type Corner, type Furnishing, QUARTER, listCorners, furnishCell } from './replicaFurniture.ts'
import type { Rect } from './shapes.ts'

export const CELL = 3.4
export const WALL = 0.2
export const DOORWAY = 1.1
export const ORIGIN: Point = { x: 160, z: 110 }
export const MOST_CELLS = { columns: MOST_COLUMNS, rows: MOST_ROWS }
const DEAD_LAMPS = [0.12, 0.35, 0.5, 0.8, 0.85]
const DOOR_GAP = 0.04
const NEAR = 0.6
const STEP_OFF = 0.35
const ON_COURSE = 0.02

export type Fixture = Point & { yaw: number; room: number }
export type ReplicaRoom = Omit<PlanRoom, 'cells' | 'kind'> & { kind: PlanRoom['kind'] | 'corridor'; number: string; area: Rect; cells: readonly number[] }
export type Doorway = Segment & Point & { id: number; alongX: boolean; rooms: readonly [number, number] }
export type Layout = {
  seed: number
  level: number
  columns: number
  rows: number
  cells: readonly number[]
  well: number
  links: Links
  rooms: readonly ReplicaRoom[]
  doorways: readonly Doorway[]
  walls: readonly Segment[]
  furniture: readonly Furnishing[]
  lamps: readonly boolean[]
  punches: readonly Fixture[]
  reader: Fixture
  stairs: Fixture
  terminal: Fixture
  arrival: Point
}

type Grid = Pick<Layout, 'columns' | 'rows'>
export const findCell = ({ columns, rows }: Grid, { x, z }: Point) =>
  clamp(Math.floor((z - ORIGIN.z) / CELL), 0, rows - 1) * columns + clamp(Math.floor((x - ORIGIN.x) / CELL), 0, columns - 1)
export const findCenter = ({ columns }: Pick<Grid, 'columns'>, cell: number): Point => ({ x: ORIGIN.x + ((cell % columns) + 0.5) * CELL, z: ORIGIN.z + (Math.floor(cell / columns) + 0.5) * CELL })

export const isOnPlan = ({ columns, rows }: Grid, { x, z }: Point) => x > ORIGIN.x && z > ORIGIN.z && x < ORIGIN.x + columns * CELL && z < ORIGIN.z + rows * CELL
export const findRoom = (layout: Layout, point: Point) => layout.rooms[layout.cells[findCell(layout, point)]]

function edgeSegment({ columns }: Grid, edge: number) {
  const { x, z } = findCenter({ columns }, edge >> 1)
  const alongX = edge % 2 !== 0
  return alongX ? { alongX, x, z: z + CELL / 2 } : { alongX, x: x + CELL / 2, z }
}

function segmentAt({ x, z, alongX }: Point & { alongX: boolean }, half: number): Segment {
  return alongX ? { x1: x - half, z1: z, x2: x + half, z2: z } : { x1: x, z1: z - half, x2: x, z2: z + half }
}

function traceWalls({ columns, rows, cells, doors, cuts, well }: Plan): Segment[] {
  const pieces: Segment[] = []
  const roomAt = (column: number, row: number) => (column < 0 || row < 0 || column >= columns || row >= rows ? -1 : cells[row * columns + column])
  const raise = (at: Point & { alongX: boolean }, isDoor: boolean) => {
    const whole = segmentAt(at, CELL / 2)
    const gap = segmentAt(at, DOORWAY / 2)
    pieces.push(...(isDoor ? [{ ...whole, x2: gap.x1, z2: gap.z1 }, { ...whole, x1: gap.x2, z1: gap.z2 }] : [whole]))
  }
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const [x, z] = [ORIGIN.x + column * CELL, ORIGIN.z + row * CELL]
      const cell = row * columns + column
      const [west, north] = [eastEdge(cell - 1), southEdge(cell - columns)]
      const isWell = (cell === well || cell - 1 === well) && column > 0
      if (row < rows && (roomAt(column - 1, row) !== roomAt(column, row) || cuts.has(west) || isWell)) raise({ x, z: z + CELL / 2, alongX: false }, doors.has(west))
      if (column < columns && roomAt(column, row - 1) !== roomAt(column, row)) raise({ x: x + CELL / 2, z, alongX: true }, doors.has(north))
    }
  }
  return joinPieces(pieces)
}

function joinPieces(pieces: readonly Segment[]): Segment[] {
  const joined: Segment[] = []
  for (const piece of pieces) {
    const before = joined.find((wall) => Math.hypot(wall.x2 - piece.x1, wall.z2 - piece.z1) < 0.01 && (wall.x1 === wall.x2) === (piece.x1 === piece.x2))
    if (before) Object.assign(before, { x2: piece.x2, z2: piece.z2 })
    else joined.push({ ...piece })
  }
  return joined
}

function describeRooms(rng: Rng, plan: Plan, level: number): ReplicaRoom[] {
  const { columns, cells, rooms } = plan
  const half = CELL / 2
  const sameness = level < 4 ? 0 : 0.35
  const numbered: ReplicaRoom[] = [{ id: 0, kind: 'corridor', number: '', band: -1, from: 0, width: columns, cells: cells.flatMap((room, cell) => (room === 0 ? [cell] : [])), area: { x0: ORIGIN.x, z0: ORIGIN.z, x1: ORIGIN.x + columns * CELL, z1: ORIGIN.z + plan.rows * CELL } }]
  for (const room of rooms) {
    const [first, last] = [findCenter(plan, room.cells[0]), findCenter(plan, room.cells.at(-1)!)]
    const copied = rng() < sameness ? numbered.at(-1)!.number : ''
    numbered.push({ ...room, number: copied || `${level % 10}${room.band + 1}${10 + room.from}`, area: { x0: first.x - half, z0: first.z - half, x1: last.x + half, z1: last.z + half } })
  }
  return numbered
}

function createFixture(rng: Rng, plan: Plan, room: PlanRoom, cell: number): Fixture {
  const { x, z, sideZ } = pick(rng, listCorners(findCenter(plan, cell)))
  return { x, z: z + sideZ * 0.12, yaw: sideZ < 0 ? 0 : NORTH, room: room.id }
}

function placeFixtures(rng: Rng, plan: Plan, punchCount: number) {
  const { rooms, well, columns } = plan
  const start = rooms.find(({ kind }) => kind === 'start')!
  const stairs = rooms.find(({ kind }) => kind === 'stairs')!
  const home = pick(rng, start.cells)
  const isUpper = stairs.cells.indexOf(well) < stairs.width
  const landing = well + (isUpper ? columns : -columns)
  const at = findCenter(plan, landing)
  const others = shuffled(rng, rooms.filter((room) => room !== start && room !== stairs)).slice(0, punchCount)
  return {
    arrival: findCenter(plan, home),
    terminal: createFixture(rng, plan, start, home),
    reader: { x: at.x + pick(rng, [-1, 1]) * QUARTER, z: at.z + (isUpper ? 1 : -1) * QUARTER, yaw: isUpper ? NORTH : 0, room: stairs.id },
    stairs: { x: at.x, z: at.z + (isUpper ? -1 : 1) * (CELL / 2 - STEP_OFF), yaw: isUpper ? NORTH : 0, room: stairs.id },
    punches: others.map((room) => createFixture(rng, plan, room, pick(rng, room.cells))),
  }
}

export function layOut(seed: number, level: number, punchCount: number): Layout {
  const rng = createRng(seed)
  const plan = drawPlan(rng, level, punchCount)
  const { columns, rows, cells, well, doors } = plan
  const rooms = describeRooms(rng, plan, level)
  const fixtures = placeFixtures(rng, plan, punchCount)
  const taken = [...fixtures.punches, fixtures.terminal, fixtures.reader]
  const isTaken = (corner: Corner) => taken.some((fixture) => distance(fixture, corner) < 0.4)
  const doorways = [...doors].map((edge, id): Doorway => {
    const { x, z, alongX } = edgeSegment(plan, edge)
    const cell = edge >> 1
    return { id, x, z, alongX, rooms: [cells[cell], cells[cell + (alongX ? columns : 1)]], ...segmentAt({ x, z, alongX }, DOORWAY / 2) }
  })
  return {
    seed,
    level,
    columns,
    rows,
    cells,
    well,
    links: linkCells(plan),
    rooms,
    doorways,
    walls: traceWalls(plan),
    furniture: cells.flatMap((room, cell) => (cell === well ? [] : furnishCell(rng, rooms[room].kind, findCenter(plan, cell), isTaken))),
    lamps: cells.map(() => rng() > DEAD_LAMPS[Math.min(level, DEAD_LAMPS.length) - 1]),
    ...fixtures,
  }
}

const fixtureArea = ({ x, z }: Point): Rect => ({ x0: x - 0.55, z0: z - 0.38, x1: x + 0.55, z1: z + 0.38 })

type Obstacles = { solids: Rect[]; walls: Segment[] }

function sortObstacles(layout: Layout, solids: readonly Rect[]): Obstacles[] {
  return layout.cells.map((_, cell) => {
    const { x, z } = findCenter(layout, cell)
    const reach = CELL / 2 + NEAR
    const near = { x0: x - reach, z0: z - reach, x1: x + reach, z1: z + reach }
    return { solids: solids.filter((area) => touches(area, near)), walls: layout.walls.filter((wall) => touches(findArea(wall), near)) }
  })
}

export class Replica {
  readonly layout: Layout
  private shutRooms: readonly number[] = []
  private readonly well: Rect
  private readonly obstacles: readonly Obstacles[]
  private readonly fields = new Map<number, readonly number[]>()

  constructor(layout: Layout) {
    this.layout = layout
    const { well, furniture, punches, reader, terminal } = layout
    const { x, z } = findCenter(layout, well)
    const half = CELL / 2
    this.well = { x0: x - half, z0: z - half, x1: x + half, z1: z + half }
    this.obstacles = sortObstacles(layout, [this.well, ...furniture.flatMap(({ area }) => area ?? []), ...[...punches, reader, terminal].map(fixtureArea)])
  }

  get shut() {
    return this.shutRooms
  }

  shutOnly(rooms: readonly number[]) {
    if (rooms.length === this.shutRooms.length && rooms.every((room, index) => room === this.shutRooms[index])) return
    this.shutRooms = [...rooms]
    this.fields.clear()
  }

  roomAt(point: Point) {
    return findRoom(this.layout, point)
  }

  isShut({ rooms }: Pick<Doorway, 'rooms'>) {
    return rooms.some((room) => this.shutRooms.includes(room))
  }

  keep(point: Point, radius: number) {
    const { solids, walls } = this.obstacles[findCell(this.layout, point)]
    const doors = this.shutDoors()
    for (let pass = 0; pass < 3; pass++) {
      for (const area of solids) pushFromRect(point, area, radius)
      for (const wall of walls) pushFromSegment(point, wall, radius + WALL / 2)
      for (const door of doors) pushFromSegment(point, door, radius + DOOR_GAP)
    }
  }

  clear(a: Point, b: Point) {
    const sight = findArea({ x1: a.x, z1: a.z, x2: b.x, z2: b.z })
    return ![...this.layout.walls, ...this.shutDoors()].some((wall) => touches(findArea(wall), sight) && crosses(a, b, wall)) && !crossesRect(a, b, this.well)
  }

  countSteps(point: Point): readonly number[] {
    const cell = findCell(this.layout, point)
    const known = this.fields.get(cell)
    if (known) return known
    const steps = spread(this.layout.links, cell, (door) => !this.isShut(this.layout.doorways[door]))
    this.fields.set(cell, steps)
    return steps
  }

  measureLength(from: Point, to: Point) {
    const { layout } = this
    const cell = findCell(layout, from)
    if (cell === findCell(layout, to)) return distance(from, to)
    return this.countSteps(to)[cell] * CELL + distance(from, to) / 100
  }

  next(from: Point, to: Point): Point | null {
    const { layout } = this
    const cell = findCell(layout, from)
    const steps = this.countSteps(to)
    if (steps[cell] === 0) return to
    const ahead = layout.links[cell].find((link) => steps[link.to] < steps[cell] && (link.door < 0 || !this.isShut(layout.doorways[link.door])))
    if (!ahead) return null
    const [own, onward] = [findCenter(layout, cell), findCenter(layout, ahead.to)]
    const astray = own.x === onward.x ? from.x - own.x : from.z - own.z
    return Math.abs(astray) > ON_COURSE ? own : onward
  }

  private shutDoors() {
    return this.shutRooms.length > 0 ? this.layout.doorways.filter((door) => this.isShut(door)) : []
  }
}

import { type Rng, pick, shuffled } from '../common/rng.ts'

const CORRIDOR = 0
const BAND = 3
const MOST_BANDS = 3
export const MOST_COLUMNS = 12
export const MOST_ROWS = MOST_BANDS * BAND + 1
const DEEPER = 3

type Span = { from: number; width: number }
export type PlanRoom = Span & { id: number; band: number; kind: 'office' | 'seminar' | 'reading' | 'start' | 'stairs'; cells: readonly number[] }
export type Link = { to: number; door: number }
export type Links = readonly (readonly Link[])[]
export type Plan = { columns: number; rows: number; cells: number[]; rooms: PlanRoom[]; doors: Set<number>; cuts: Set<number>; well: number }

export const eastEdge = (cell: number) => cell * 2
export const southEdge = (cell: number) => cell * 2 + 1
const listEdges = (cell: number, columns: number) => [eastEdge(cell), eastEdge(cell - 1), southEdge(cell), southEdge(cell - columns)]

export function spread(links: Links, from: number, isOpen: (door: number) => boolean = () => true): number[] {
  const steps = links.map(() => Infinity)
  steps[from] = 0
  const queue = [from]
  for (const cell of queue) {
    for (const { to, door } of links[cell]) {
      if (steps[to] < Infinity || (door >= 0 && !isOpen(door))) continue
      steps[to] = steps[cell] + 1
      queue.push(to)
    }
  }
  return steps
}

function divideBand(rng: Rng, columns: number, level: number): Span[] {
  const half = Math.floor(columns / 2)
  const crossings = [1 + Math.floor(rng() * (half - 1)), half + 1 + Math.floor(rng() * (columns - half - 2))]
  const spans: Span[] = []
  for (let from = 0; from < columns; from++) {
    if (crossings.includes(from)) continue
    const end = crossings.find((crossing) => crossing > from) ?? columns
    const width = Math.min(end - from, pick(rng, level < DEEPER ? [1, 2, 2, 3] : [1, 1, 2, 2, 3, 4]))
    spans.push({ from, width })
    from += width - 1
  }
  return spans
}

function createRoom({ from, width }: Span, id: number, band: number, columns: number): PlanRoom {
  const corner = (band * BAND + 1) * columns + from
  const cells = [0, columns].flatMap((below) => Array.from({ length: width }, (_, offset) => corner + below + offset))
  return { id, band, from, width, kind: width === 1 ? 'office' : width === 2 ? 'seminar' : 'reading', cells }
}

function layRooms(rng: Rng, level: number): Plan {
  const columns = Math.min(MOST_COLUMNS, 9 + Math.floor((level - 1) / 2))
  const bands = level < DEEPER ? 2 : MOST_BANDS
  const rows = bands * BAND + 1
  const cells = Array.from({ length: rows * columns }, () => CORRIDOR)
  const rooms: PlanRoom[] = []
  const sameness = Math.min(0.8, level * 0.15)
  let spans = divideBand(rng, columns, level)
  for (let band = 0; band < bands; band++) {
    if (band > 0 && rng() > sameness) spans = divideBand(rng, columns, level)
    for (const span of spans) rooms.push(createRoom(span, rooms.length + 1, band, columns))
  }
  for (const room of rooms) for (const cell of room.cells) cells[cell] = room.id
  return { columns, rows, cells, rooms, doors: new Set(), cuts: new Set(), well: -1 }
}

function chooseDoors(rng: Rng, { band, from, width, cells }: PlanRoom, next: PlanRoom | undefined, columns: number) {
  const anywhere = () => Math.floor(rng() * width)
  const sides = rng() < 0.55 ? ['north', 'south'] : [rng() < 0.5 ? 'north' : 'south']
  const chosen = sides.map((side) => southEdge(side === 'north' ? cells[anywhere()] - columns : cells[width + anywhere()]))
  if (next?.band === band && next.from === from + width && rng() < 0.3) chosen.push(eastEdge(cells[width - 1 + (rng() < 0.5 ? width : 0)]))
  return chosen
}

function hangDoors(rng: Rng, { columns, rooms, doors }: Plan) {
  for (const room of rooms) for (const door of chooseDoors(rng, room, rooms[room.id], columns)) doors.add(door)
}

export function linkCells({ columns, rows, cells, doors, cuts, well }: Plan): Links {
  const links: Link[][] = cells.map(() => [])
  const hung = [...doors]
  const join = (from: number, to: number, edge: number) => {
    const door = hung.indexOf(edge)
    if (from === well || to === well || cuts.has(edge) || (cells[from] !== cells[to] && door < 0)) return
    links[from].push({ to, door })
    links[to].push({ to: from, door })
  }
  for (let cell = 0; cell < cells.length; cell++) {
    if (cell % columns < columns - 1) join(cell, cell + 1, eastEdge(cell))
    if (cell < (rows - 1) * columns) join(cell, cell + columns, southEdge(cell))
  }
  return links
}

const isWhole = (plan: Plan) => spread(linkCells(plan), 0).every((steps, cell) => steps < Infinity || cell === plan.well)

function blockCorridors(rng: Rng, plan: Plan, level: number) {
  const { columns, cells, cuts } = plan
  const edges = cells.flatMap((room, cell) => (room === CORRIDOR && cell % columns < columns - 1 && cells[cell + 1] === CORRIDOR ? [eastEdge(cell)] : []))
  for (const edge of shuffled(rng, edges).slice(0, Math.min(5, level - 1))) {
    cuts.add(edge)
    if (!isWhole(plan)) cuts.delete(edge)
  }
}

function placeStairs(rng: Rng, plan: Plan) {
  const { columns, doors, rooms } = plan
  const start = pick(rng, rooms.filter(({ width }) => width <= 2))
  if (!start) return false
  start.kind = 'start'
  const steps = spread(linkCells(plan), start.cells[0])
  const farthest = rooms.filter((room) => room !== start).sort((a, b) => steps[b.cells[0]] - steps[a.cells[0]])
  for (const room of farthest.slice(0, 3)) {
    for (const cell of shuffled(rng, room.cells.filter((entry) => !listEdges(entry, columns).some((edge) => doors.has(edge))))) {
      plan.well = cell
      room.kind = 'stairs'
      if (isWhole(plan)) return true
    }
  }
  return false
}

export function drawPlan(rng: Rng, level: number, leastRooms: number): Plan {
  for (;;) {
    const plan = layRooms(rng, level)
    if (plan.rooms.length < leastRooms + 2) continue
    hangDoors(rng, plan)
    if (!placeStairs(rng, plan)) continue
    blockCorridors(rng, plan, level)
    return plan
  }
}

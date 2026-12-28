import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { CEILING_HEIGHT, FLOOR_HEIGHT, SIMULA_POLYGON, WALL_THICKNESS, type Floor, type Opening, type Rect, type Room, type Wall, breaches, doors, floors, heightAt, passages, roomAt, roomById, rooms, stairs, walls, measureWall } from '../../../../shared/map/building.ts'
import { Batch, getChunkKey } from '../../engine/batch.ts'
import { FRAMES, getLeafKind } from './leaves.ts'
import { FINISHES, type Finish, type Materials } from '../../engine/materials.ts'
import { cutOut } from '../../engine/rects.ts'
import { addSpiral } from './spiral.ts'
import { PUB_WINDOW } from '../../../../shared/map/pub.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { isInTower } from '../../../../shared/map/tower.ts'

const PIPE_SIDES = 8
export const BREACH_HEIGHT = 2.2
const BANDS = [0.12, 0.72, 1.32, 1.92, 2.52]
const CUBES = new Set(['simula', 'smalltalk', 'foyer', 'shell', 'sed', 'reception', 'wardrobe'])

type Look = { floor: Finish; wall: Finish; ceiling: Finish }
const looks: Record<Room['kind'], Look> = {
  corridor: { floor: 'terrazzo', wall: 'whitePlaster', ceiling: 'blackCeiling' },
  stairs: { floor: 'terrazzo', wall: 'concrete', ceiling: 'blackCeiling' },
  void: { floor: 'terrazzo', wall: 'concrete', ceiling: 'blackCeiling' },
  shaft: { floor: 'concreteFloor', wall: 'concrete', ceiling: 'ceilingConcrete' },
  seminar: { floor: 'redCarpet', wall: 'oak', ceiling: 'ceilingTile' },
  group: { floor: 'greenCarpet', wall: 'greenPlaster', ceiling: 'ceilingTile' },
  terminal: { floor: 'carpet', wall: 'concrete', ceiling: 'blackCeiling' },
  office: { floor: 'oakFloor', wall: 'plaster', ceiling: 'ceilingTile' },
  print: { floor: 'tile', wall: 'concrete', ceiling: 'ceilingTile' },
  library: { floor: 'greenCarpet', wall: 'oak', ceiling: 'ceilingTile' },
  auditorium: { floor: 'oakFloor', wall: 'darkOak', ceiling: 'darkOak' },
  canteen: { floor: 'terrazzo', wall: 'redBrick', ceiling: 'blackCeiling' },
  kitchen: { floor: 'terrazzo', wall: 'kitchenTile', ceiling: 'ceilingTile' },
  toilet: { floor: 'tile', wall: 'kitchenTile', ceiling: 'plaster' },
  wardrobe: { floor: 'terrazzo', wall: 'concrete', ceiling: 'blackCeiling' },
  lounge: { floor: 'terrazzo', wall: 'plaster', ceiling: 'blackCeiling' },
  nest: { floor: 'concreteFloor', wall: 'brick', ceiling: 'ceilingConcrete' },
  pub: { floor: 'concrete', wall: 'concrete', ceiling: 'blackCeiling' },
  technical: { floor: 'concreteFloor', wall: 'concrete', ceiling: 'ceilingConcrete' },
  archive: { floor: 'concreteFloor', wall: 'concrete', ceiling: 'ceilingConcrete' },
  storage: { floor: 'concreteFloor', wall: 'brick', ceiling: 'ceilingConcrete' },
  outdoor: { floor: 'snow', wall: 'facade', ceiling: 'concrete' },
  lift: { floor: 'step', wall: 'steel', ceiling: 'steel' },
  dining: { floor: 'oakFloor', wall: 'oak', ceiling: 'slats' },
  server: { floor: 'tile', wall: 'paintedSteel', ceiling: 'blackCeiling' },
  exam: { floor: 'linoleum', wall: 'ochrePlaster', ceiling: 'ceilingTile' },
  lab: { floor: 'concreteFloor', wall: 'whitePlaster', ceiling: 'blackCeiling' },
  master: { floor: 'redCarpet', wall: 'darkOak', ceiling: 'blackCeiling' },
  garage: { floor: 'concreteFloor', wall: 'concrete', ceiling: 'ceilingConcrete' },
  waste: { floor: 'concreteFloor', wall: 'brick', ceiling: 'ceilingConcrete' },
  bunker: { floor: 'concreteFloor', wall: 'whitePlaster', ceiling: 'ceilingConcrete' },
}
const towerCorridors: Partial<Record<Floor, Look>> = {
  1: looks.dining,
  2: { floor: 'carpet', wall: 'greenPlaster', ceiling: 'ceilingTile' },
  4: looks.exam,
  6: looks.office,
  7: looks.archive,
  8: looks.technical,
}

const upstairs: Partial<Record<Room['kind'], Look>> = {
  corridor: { floor: 'linoleum', wall: 'whitePlaster', ceiling: 'slats' },
  seminar: { floor: 'blueCarpet', wall: 'whitePlaster', ceiling: 'ceilingTile' },
  group: { floor: 'carpet', wall: 'ochrePlaster', ceiling: 'ceilingTile' },
  lounge: { floor: 'oakFloor', wall: 'whitePlaster', ceiling: 'slats' },
}

const getLook = (room: Room): Look => {
  if (room.id === 'smalltalk') return { floor: 'oakFloor', wall: 'oak', ceiling: 'darkOak' }
  if (room.id === 'spiral' && room.floor === 0) return looks.library
  if (room.id === 'foyer') return { ...looks.lounge, wall: 'redBrick' }
  if (room.id === 'west' || room.id === 'cross') return { floor: 'linoleum', wall: 'concrete', ceiling: 'blackCeiling' }
  if (isInTower(room) && room.kind === 'corridor') return towerCorridors[room.floor] ?? looks.corridor
  if (room.floor < 0 && room.kind === 'corridor') return looks.technical
  return (room.floor > 0 && !isInTower(room) && upstairs[room.kind]) || looks[room.kind]
}
const open = (room: Room) => room.kind === 'corridor' || room.kind === 'canteen' || room.kind === 'lounge'

function split(area: Rect): Rect[] {
  const parts: Rect[] = []
  for (let x = area.x0; x < area.x1 - 1e-3;) {
    const next = Math.min(area.x1, (Math.floor(x / 24 + 1e-6) + 1) * 24)
    parts.push({ ...area, x0: x, x1: next })
    x = next
  }
  return parts
}

export const holesAbove = (floor: Floor): Rect[] => [
  ...rooms.filter((room) => room.floor === floor + 1 && room.kind === 'void').flatMap(({ rects }) => rects),
  ...stairs.filter((stair) => stair.floor === floor).map(({ rect }) => rect),
]
export const skyAbove = (floor: Floor): Rect[] => [...holesAbove(floor), ...rooms.filter((room) => room.floor === floor && room.kind === 'outdoor').flatMap(({ rects }) => rects)]
const inHole = (holes: Rect[], x: number, z: number) => holes.some((hole) => x > hole.x0 && x < hole.x1 && z > hole.z0 && z < hole.z1)
const exposed = (holes: Rect[], from: number, to: number, beyond: (at: number) => [number, number]) => {
  const cuts = [...new Set([from, to, ...holes.flatMap(({ x0, x1, z0, z1 }) => [x0, x1, z0, z1]).filter((cut) => cut > from && cut < to)])].sort((a, b) => a - b)
  return cuts.slice(1).map((cut, index) => [cuts[index], cut]).filter(([start, end]) => !inHole(holes, ...beyond((start + end) / 2)))
}
const getOverhang = ({ floor, rects }: Room) => (floor < 1 ? [] : cutOut(rects, rooms.filter((room) => room.floor === floor - 1 && room.kind !== 'outdoor').flatMap((room) => room.rects)))
export const getFinish = (room: Room | null, other: Room | null): Finish => {
  if (!room) return other && CUBES.has(other.id) ? 'redBrick' : 'facade'
  if (room.floor === 0 && open(room) && other && CUBES.has(other.id)) return 'redBrick'
  if (room.id === 'culvert' && other?.id === 'escape') return 'redBrick'
  return getLook(room).wall
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.02

export function buildStructure(materials: Materials) {
  const batch = new Batch<Finish>((key) => FINISHES[key])

  const plane = (finish: Finish, floor: Floor, area: Rect, y: number, up: boolean) => {
    for (const { x0, x1, z0, z1 } of split(area)) {
      if (up) batch.quad(finish, getChunkKey(floor, x0 + 0.01), [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0])
      else batch.quad(finish, getChunkKey(floor, x0 + 0.01), [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1])
    }
  }

  for (const room of rooms) {
    const base = room.floor * FLOOR_HEIGHT
    const look = getLook(room)
    for (const area of room.rects) {
      if (room.kind === 'stairs' || room.kind === 'void') {
        if (!stairs.some(({ id, floor }) => id === room.id && floor === room.floor)) plane(look.ceiling, room.floor, area, base + CEILING_HEIGHT, false)
        continue
      }
      const floorParts = cutOut([area], holesAbove(room.floor - 1))
      for (const part of floorParts) plane(look.floor, room.floor, part, base, true)
      if (room.kind === 'outdoor') continue
      for (const part of cutOut(floorParts, holesAbove(room.floor))) plane(look.ceiling, room.floor, part, base + CEILING_HEIGHT, false)
    }
    for (const { x0, x1, z0, z1 } of getOverhang(room)) batch.box('concrete', getChunkKey(room.floor - 1, x0), x0, base - FLOOR_HEIGHT + CEILING_HEIGHT, z0, x1, base - 0.02, z1)
  }

  const shape = new THREE.Shape(SIMULA_POLYGON.filter(({ z }) => z < 0).concat([{ x: SIMULA_POLYGON[4].x, z: 0 }, { x: SIMULA_POLYGON[0].x, z: 0 }]).map(({ x, z }) => new THREE.Vector2(x, z)))
  const fan = THREE.ShapeUtils.triangulateShape(shape.getPoints(), [])
  const outline = shape.getPoints()
  for (const [a, b, c] of fan) {
    const corners = [outline[a], outline[b], outline[c]]
    const clockwise = THREE.ShapeUtils.area(corners) > 0
    const [p, q, r] = clockwise ? [corners[0], corners[2], corners[1]] : corners
    const chunk = getChunkKey(0, 70)
    batch.quad('oakFloor', chunk, [p.x, 0, p.y], [q.x, 0, q.y], [r.x, 0, r.y], [r.x, 0, r.y])
    batch.quad('darkOak', chunk, [p.x, CEILING_HEIGHT, p.y], [r.x, CEILING_HEIGHT, r.y], [q.x, CEILING_HEIGHT, q.y], [q.x, CEILING_HEIGHT, q.y])
  }

  for (const floor of floors) for (const { x0, x1, z0, z1 } of holesAbove(floor)) {
    const holes = holesAbove(floor)
    const chunk = getChunkKey(floor, (x0 + x1) / 2)
    const [low, high] = [floor * FLOOR_HEIGHT + CEILING_HEIGHT, (floor + 1) * FLOOR_HEIGHT]
    for (const [from, to] of exposed(holes, x0, x1, (x) => [x, z0 - 0.05])) batch.quad('concrete', chunk, [from, low, z0], [to, low, z0], [to, high, z0], [from, high, z0])
    for (const [from, to] of exposed(holes, x0, x1, (x) => [x, z1 + 0.05])) batch.quad('concrete', chunk, [to, low, z1], [from, low, z1], [from, high, z1], [to, high, z1])
    for (const [from, to] of exposed(holes, z0, z1, (z) => [x0 - 0.05, z])) batch.quad('concrete', chunk, [x0, low, to], [x0, low, from], [x0, high, from], [x0, high, to])
    for (const [from, to] of exposed(holes, z0, z1, (z) => [x1 + 0.05, z])) batch.quad('concrete', chunk, [x1, low, from], [x1, low, to], [x1, high, to], [x1, high, from])
  }

  type Span = { floor: Floor; x1: number; z1: number; x2: number; z2: number }
  const panel = (span: Span, y0: number, y1: number, thickness: number, left: Finish, right: Finish, offset = 0, startExtra = 0, endExtra = 0) => {
    const length = Math.hypot(span.x2 - span.x1, span.z2 - span.z1)
    const dx = (span.x2 - span.x1) / length
    const dz = (span.z2 - span.z1) / length
    const nx = -dz
    const nz = dx
    const base = span.floor * FLOOR_HEIGHT
    const from = -startExtra
    const to = length + endExtra
    const pieces = Math.max(1, Math.ceil((to - from) / 24))
    for (let piece = 0; piece < pieces; piece++) {
      const s = from + ((to - from) * piece) / pieces
      const e = from + ((to - from) * (piece + 1)) / pieces
      const point = (along: number, side: number, y: number): [number, number, number] => [
        span.x1 + dx * along + nx * (offset + (side * thickness) / 2),
        base + y,
        span.z1 + dz * along + nz * (offset + (side * thickness) / 2),
      ]
      const chunk = getChunkKey(span.floor, span.x1 + dx * ((s + e) / 2))
      batch.quad(right, chunk, point(s, 1, y0), point(e, 1, y0), point(e, 1, y1), point(s, 1, y1))
      batch.quad(left, chunk, point(e, -1, y0), point(s, -1, y0), point(s, -1, y1), point(e, -1, y1))
      batch.quad(left, chunk, point(s, 1, y1), point(e, 1, y1), point(e, -1, y1), point(s, -1, y1))
      batch.quad(left, chunk, point(s, -1, y0), point(e, -1, y0), point(e, 1, y0), point(s, 1, y0))
      if (piece === 0) batch.quad(left, chunk, point(s, -1, y0), point(s, 1, y0), point(s, 1, y1), point(s, -1, y1))
      if (piece === pieces - 1) batch.quad(right, chunk, point(e, 1, y0), point(e, -1, y0), point(e, -1, y1), point(e, 1, y1))
    }
  }

  const glazing = (span: Span, y0: number, y1: number, gap: number, bar: number, frame: Finish = 'frame') => {
    const length = Math.hypot(span.x2 - span.x1, span.z2 - span.z1)
    const dx = (span.x2 - span.x1) / length
    const dz = (span.z2 - span.z1) / length
    const at = (along: number) => ({ x: span.x1 + dx * along, z: span.z1 + dz * along })
    const piece = (from: number, to: number, low: number, high: number, thickness: number, finish: Finish) => {
      const a = at(from)
      const b = at(to)
      panel({ floor: span.floor, x1: a.x, z1: a.z, x2: b.x, z2: b.z }, low, high, thickness, finish, finish)
    }
    piece(0, length, y0, y0 + bar, bar * 1.6, frame)
    piece(0, length, y1 - bar, y1, bar * 1.6, frame)
    const count = Math.max(1, Math.round(length / gap))
    for (let i = 0; i <= count; i++) {
      const center = Math.min(length - bar / 2, Math.max(bar / 2, (i / count) * length))
      piece(center - bar / 2, center + bar / 2, y0 + bar, y1 - bar, bar * 1.6, frame)
      if (i === count) continue
      const base = span.floor * FLOOR_HEIGHT
      const a = at((i / count) * length)
      const b = at(((i + 1) / count) * length)
      batch.quad('glass', getChunkKey(span.floor, a.x), [a.x, base + y0, a.z], [b.x, base + y0, b.z], [b.x, base + y1, b.z], [a.x, base + y1, a.z])
    }
  }

  const beside = (span: Span) => {
    const length = Math.hypot(span.x2 - span.x1, span.z2 - span.z1)
    const nx = (-(span.z2 - span.z1) / length) * 0.4
    const nz = ((span.x2 - span.x1) / length) * 0.4
    const x = (span.x1 + span.x2) / 2
    const z = (span.z1 + span.z2) / 2
    return [roomAt(span.floor, x - nx, z - nz) ?? null, roomAt(span.floor, x + nx, z + nz) ?? null] as const
  }
  const sides = (span: Span): [Finish, Finish] => {
    const [left, right] = beside(span)
    return [getFinish(left, right), getFinish(right, left)]
  }

  const horizontal = (wall: Wall) => near(wall.z1, wall.z2)
  const extra = (wall: Wall, x: number, z: number) => {
    const touches = (other: { x1: number; z1: number; x2: number; z2: number }) => (near(other.x1, x) && near(other.z1, z)) || (near(other.x2, x) && near(other.z2, z))
    const straight = walls.some((other) => other !== wall && other.floor === wall.floor && horizontal(other) === horizontal(wall) && touches(other))
    const door = passages.some((entry) => entry.floor === wall.floor && Math.abs(entry.x - x) + Math.abs(entry.z - z) < entry.width / 2 + 0.03)
    return straight || door ? 0 : WALL_THICKNESS / 2 - 0.001
  }

  const solid = (wall: Span, y0: number, y1: number, before = 0, after = 0) => {
    const [left, right] = sides(wall)
    panel(wall, y0, y1, WALL_THICKNESS, left, right, 0, before, after)
    if (y0 === 0) panel(wall, 0, 0.09, WALL_THICKNESS + 0.028, 'skirting', 'skirting', 0, 0, 0)
    beside(wall).forEach((room, index) => {
      if (room?.id !== 'simula') return
      const out = index === 0 ? -1 : 1
      const lit = Math.max(y0, 0.1)
      panel(wall, lit, y1, 0.01, 'amber', 'amber', out * (WALL_THICKNESS / 2 + 0.006))
      for (const low of BANDS) {
        const [from, to] = [Math.max(low, y0), Math.min(low + 0.57, y1)]
        if (to > from) panel(wall, from, to, 0.05, 'oak', 'oak', out * (WALL_THICKNESS / 2 + 0.04))
      }
    })
  }

  const balustrade = (span: Span) => {
    glazing(span, 0.06, 1.02, 1.5, 0.025)
    panel(span, 1.02, 1.07, 0.07, 'steel', 'steel')
  }

  for (const wall of walls) {
    const length = measureWall(wall)
    if (length < 0.02) continue
    const before = extra(wall, wall.x1, wall.z1)
    const after = extra(wall, wall.x2, wall.z2)
    if (wall.kind === 'plaster') solid(wall, 0, CEILING_HEIGHT, before, after)
    else if (wall.kind === 'window') {
      const sill = 0.88
      solid(wall, 0, sill, before, after)
      solid(wall, 2.62, CEILING_HEIGHT, before, after)
      glazing(wall, sill, 2.62, 1.45, 0.06)
    } else if (wall.kind === 'ribbon') {
      solid(wall, 0, PUB_WINDOW.sill, before, after)
      solid(wall, PUB_WINDOW.head, CEILING_HEIGHT, before, after)
      glazing(wall, PUB_WINDOW.sill, PUB_WINDOW.head, 2.75, 0.04)
    } else if (wall.kind === 'glass') {
      const [left, right] = beside(wall)
      const outer = !left || !right
      glazing(wall, 0, 2.5, 1.5, 0.06, outer ? 'mullion' : 'frame')
      glazing(wall, 2.5, CEILING_HEIGHT, 1.5, 0.06, outer ? 'mullion' : 'frame')
      if (outer) {
        const inward = left ? -0.14 : 0.14
        panel(wall, 0.9, 0.93, 0.03, 'frame', 'frame', inward)
        panel(wall, 0.46, 0.475, 0.015, 'frame', 'frame', inward)
        const [dx, dz] = [(wall.x2 - wall.x1) / length, (wall.z2 - wall.z1) / length]
        for (let along = 0.75; along < length; along += 1.5) {
          const [x, z] = [wall.x1 + dx * along - dz * inward, wall.z1 + dz * along + dx * inward]
          const y = wall.floor * FLOOR_HEIGHT
          batch.box('frame', getChunkKey(wall.floor, x), x - 0.012, y, z - 0.012, x + 0.012, y + 0.9, z + 0.012)
        }
      }
    } else if (wall.kind === 'entrance') {
      glazing(wall, 2.5, CEILING_HEIGHT, 1.5, 0.06, 'mullion')
    } else if (wall.kind === 'partition') {
      glazing(wall, 0, 2.62, 1.2, 0.05)
      solid(wall, 2.62, CEILING_HEIGHT, before, after)
      panel(wall, 1.25, 1.55, 0.016, 'frosted', 'frosted')
    } else if (wall.kind === 'counter') {
      panel(wall, 0, 1.02, 0.3, 'oak', 'oak')
      panel(wall, 1.02, 1.07, 0.62, 'step', 'step')
      glazing(wall, 1.6, 2.62, 1.6, 0.04)
      solid(wall, 2.62, CEILING_HEIGHT, before, after)
    } else {
      const stair = stairs.find(({ id, floor }) => floor === wall.floor && wall.rooms.includes(id))
      if (stair?.isSpiral) continue
      if (!stair) {
        balustrade(wall)
        continue
      }
      const lengthwise = stair.axis === 'x'
      if (horizontal(wall) !== lengthwise) {
        panel(wall, 0, FLOOR_HEIGHT, 0.12, 'concrete', 'concrete')
        continue
      }
      const count = 12
      const chunk = getChunkKey(stair.floor, (wall.x1 + wall.x2) / 2)
      const base = stair.floor * FLOOR_HEIGHT
      const { rect } = stair
      const [from, to, across] = lengthwise ? [wall.x1, wall.x2, wall.z1] : [wall.z1, wall.z2, wall.x1]
      const [near, far] = lengthwise ? [rect.x0, rect.x1] : [rect.z0, rect.z1]
      const center = lengthwise ? (rect.z0 + rect.z1) / 2 : (rect.x0 + rect.x1) / 2
      const outward = across < center ? -1 : 1
      const top = (along: number) => {
        const clamped = Math.min(far, Math.max(near, along))
        return lengthwise ? heightAt(stair.floor, clamped, center) : heightAt(stair.floor, center, clamped)
      }
      type Corner = [along: number, y: number, across: number]
      const quad = (material: Parameters<typeof batch.quad>[0], ...corners: [Corner, Corner, Corner, Corner]) => {
        const [p, q, r, s] = corners.map(([along, y, over]): [number, number, number] => (lengthwise ? [along, y, over] : [over, y, along]))
        if (lengthwise) batch.quad(material, chunk, p, q, r, s)
        else batch.quad(material, chunk, s, r, q, p)
      }
      for (let i = 0; i < count; i++) {
        const a = from + ((to - from) * i) / count
        const b = from + ((to - from) * (i + 1)) / count
        const face = across + outward * 0.05
        const inner = across - outward * 0.05
        const [p, q] = outward < 0 ? [b, a] : [a, b]
        quad('concrete', [p, base, face], [q, base, face], [q, top(q) + 0.16, face], [p, top(p) + 0.16, face])
        quad('concrete', [q, top(q) - 0.2, inner], [p, top(p) - 0.2, inner], [p, top(p) + 0.16, inner], [q, top(q) + 0.16, inner])
        quad('concrete', [a, top(a) + 0.16, across + 0.05], [b, top(b) + 0.16, across + 0.05], [b, top(b) + 0.16, across - 0.05], [a, top(a) + 0.16, across - 0.05])
        quad('glass', [a, top(a) + 0.16, across], [b, top(b) + 0.16, across], [b, top(b) + 1, across], [a, top(a) + 1, across])
        quad('steel', [a, top(a) + 1, across + 0.035], [b, top(b) + 1, across + 0.035], [b, top(b) + 1.05, across + 0.035], [a, top(a) + 1.05, across + 0.035])
        quad('steel', [b, top(b) + 1, across - 0.035], [a, top(a) + 1, across - 0.035], [a, top(a) + 1.05, across - 0.035], [b, top(b) + 1.05, across - 0.035])
        quad('steel', [a, top(a) + 1.05, across + 0.035], [b, top(b) + 1.05, across + 0.035], [b, top(b) + 1.05, across - 0.035], [a, top(a) + 1.05, across - 0.035])
      }
    }
  }

  for (const stair of stairs.filter(({ isSpiral }) => isSpiral)) addSpiral(batch, stair)

  for (const { id, floor, axis, low, high, rect } of stairs.filter(({ isSpiral }) => !isSpiral)) {
    if (id === 'ramp') {
      const [foot, head] = [floor * FLOOR_HEIGHT, (floor + 1) * FLOOR_HEIGHT]
      batch.quad('concrete', getChunkKey(floor, low), [high, head, rect.z1], [low, foot, rect.z1], [low, foot, rect.z0], [high, head, rect.z0])
      continue
    }
    const steps = 24
    const run = (high - low) / steps
    const rise = FLOOR_HEIGHT / steps
    const chunk = getChunkKey(floor, (rect.x0 + rect.x1) / 2)
    const tread = (material: 'stair' | 'step', from: number, to: number, y0: number, y1: number, inset: number) =>
      axis === 'x'
        ? batch.box(material, chunk, from, y0, rect.z0 + inset, to, y1, rect.z1 - inset)
        : batch.box(material, chunk, rect.x0 + inset, y0, from, rect.x1 - inset, y1, to)
    for (let i = 0; i < steps; i++) {
      const a = low + run * i
      const y = floor * FLOOR_HEIGHT + rise * (i + 0.5)
      tread('stair', Math.min(a, a + run), Math.max(a, a + run), y - rise, y, 0)
      tread('step', a - (run > 0 ? 0.012 : 0.045), a + (run > 0 ? 0.045 : 0.012), y - 0.03, y + 0.004, 0.05)
    }
  }

  const getSpan = ({ floor, x, z, alongX, width }: Opening): Span => {
    const [dx, dz] = alongX ? [width / 2, 0] : [0, width / 2]
    return { floor, x1: x - dx, z1: z - dz, x2: x + dx, z2: z + dz }
  }
  for (const breach of breaches) solid(getSpan(breach), BREACH_HEIGHT, CEILING_HEIGHT)
  for (const door of doors) {
    const half = door.width / 2
    solid(getSpan(door), DOOR_HEIGHT + 0.06, CEILING_HEIGHT)
    const chunk = getChunkKey(door.floor, door.x)
    const base = door.floor * FLOOR_HEIGHT
    const deep = WALL_THICKNESS / 2 + 0.02
    const { finish, casing } = FRAMES[getLeafKind(door)]
    const post = (from: number, to: number, low: number, high: number) =>
      door.alongX
        ? batch.box(finish, chunk, door.x + from, base + low, door.z - deep, door.x + to, base + high, door.z + deep)
        : batch.box(finish, chunk, door.x - deep, base + low, door.z + from, door.x + deep, base + high, door.z + to)
    post(-half - casing, -half + 0.05, 0, DOOR_HEIGHT)
    post(half - 0.05, half + casing, 0, DOOR_HEIGHT)
    post(-half - casing, half + casing, DOOR_HEIGHT, DOOR_HEIGHT + 0.06 + casing)
  }

  const services = (floor: Floor, x0: number, x1: number, z: number) => {
    const y = floor * FLOOR_HEIGHT + CEILING_HEIGHT
    for (const part of split({ x0, x1, z0: 0, z1: 0 })) {
      const chunk = getChunkKey(floor, part.x0 + 0.01)
      batch.box('frame', chunk, part.x0, y - 0.22, z + 0.9, part.x1, y - 0.2, z + 1.15)
      batch.box('frame', chunk, part.x0, y - 0.22, z + 0.9, part.x1, y - 0.14, z + 0.915)
      batch.box('frame', chunk, part.x0, y - 0.22, z + 1.135, part.x1, y - 0.14, z + 1.15)
      for (let i = 0; i < PIPE_SIDES; i++) {
        const [a0, a1] = [i, i + 1].map((side) => (side / PIPE_SIDES) * TAU) as [number, number]
        const at = (angle: number): [number, number] => [y - 0.24 + Math.sin(angle) * 0.17, z + 0.42 + Math.cos(angle) * 0.17]
        const [ya, za] = at(a0)
        const [yb, zb] = at(a1)
        batch.quad('frame', chunk, [part.x0, ya, za], [part.x1, ya, za], [part.x1, yb, zb], [part.x0, yb, zb])
      }
      for (let x = Math.ceil(part.x0 / 2.5) * 2.5; x < part.x1; x += 2.5) {
        batch.box('frame', chunk, x, y - 0.43, z + 0.24, x + 0.03, y, z + 0.6)
        batch.quad('frame', chunk, [x, y - 0.24, z + 0.89], [x + 0.03, y - 0.24, z + 0.89], [x + 0.03, y, z + 0.89], [x, y, z + 0.89])
      }
    }
  }
  for (const floor of [0, 1, 2]) {
    const room = roomById(floor, `corridor${floor}`)
    const [area] = room.rects
    services(room.floor, area.x0 + 0.1, area.x1 - 0.1, area.z0)
    services(room.floor, area.x0 + 0.1, area.x1 - 0.1, area.z0 + 2.6)
  }
  const [culvert] = roomById(-1, 'culvert').rects
  services(-1, culvert.x0 + 0.1, culvert.x1 - 0.1, culvert.z0)
  for (const id of ['entrance', 'canteen']) {
    for (const { x0, x1, z0, z1 } of roomById(0, id).rects) {
      for (let z = z0 + 1.4; z < z1 - 1.6; z += 3.4) for (const [from, to] of exposed(holesAbove(0), x0, x1, (x) => [x, z])) if (to - from > 1) services(0, from + 0.1, to - 0.1, z)
    }
  }
  return batch.meshes(materials)
}

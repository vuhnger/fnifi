import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT, SIMULA_POLYGON, WALL_THICKNESS, type Floor, type Rect, type Room, type Wall, doors, heightAt, roomAt, roomById, rooms, stairs, walls } from '../../shared/building.ts'
import { Batch, chunkOf } from './batch.ts'
import { FINISHES, type Finish, type Materials } from './materials.ts'

export const DOOR_HEIGHT = 2.12

const BANDS = [0.12, 0.72, 1.32, 1.92, 2.52]
const CUBES = new Set(['simula', 'smalltalk', 'foyer', 'shell', 'sed', 'reception', 'wardrobe'])

type Look = { floor: Finish; wall: Finish; ceiling: Finish }
const looks: Record<Room['kind'], Look> = {
  corridor: { floor: 'terrazzo', wall: 'plaster', ceiling: 'blackCeiling' },
  stairs: { floor: 'terrazzo', wall: 'concrete', ceiling: 'blackCeiling' },
  void: { floor: 'terrazzo', wall: 'concrete', ceiling: 'blackCeiling' },
  shaft: { floor: 'concreteFloor', wall: 'concrete', ceiling: 'ceilingConcrete' },
  seminar: { floor: 'carpet', wall: 'plaster', ceiling: 'ceilingTile' },
  group: { floor: 'carpet', wall: 'plaster', ceiling: 'ceilingTile' },
  terminal: { floor: 'carpet', wall: 'plaster', ceiling: 'ceilingTile' },
  office: { floor: 'carpet', wall: 'plaster', ceiling: 'ceilingTile' },
  print: { floor: 'terrazzo', wall: 'plaster', ceiling: 'ceilingTile' },
  library: { floor: 'carpet', wall: 'oak', ceiling: 'ceilingTile' },
  auditorium: { floor: 'oakFloor', wall: 'darkOak', ceiling: 'darkOak' },
  canteen: { floor: 'terrazzo', wall: 'redBrick', ceiling: 'blackCeiling' },
  kitchen: { floor: 'terrazzo', wall: 'kitchenTile', ceiling: 'ceilingTile' },
  wardrobe: { floor: 'terrazzo', wall: 'concrete', ceiling: 'blackCeiling' },
  lounge: { floor: 'terrazzo', wall: 'plaster', ceiling: 'blackCeiling' },
  nest: { floor: 'concreteFloor', wall: 'brick', ceiling: 'ceilingConcrete' },
}

const lookOf = (room: Room): Look => {
  if (room.id === 'smalltalk') return { floor: 'oakFloor', wall: 'oak', ceiling: 'darkOak' }
  if (room.id === 'foyer') return { ...looks.lounge, wall: 'redBrick' }
  return looks[room.kind]
}
const open = (room: Room) => room.kind === 'corridor' || room.kind === 'canteen' || room.kind === 'lounge'

function subtract(area: Rect, hole: Rect): Rect[] {
  const x0 = Math.max(area.x0, hole.x0)
  const x1 = Math.min(area.x1, hole.x1)
  const z0 = Math.max(area.z0, hole.z0)
  const z1 = Math.min(area.z1, hole.z1)
  if (x0 >= x1 - 1e-3 || z0 >= z1 - 1e-3) return [area]
  return [
    { ...area, x1: x0 },
    { ...area, x0: x1 },
    { x0, x1, z0: area.z0, z1: z0 },
    { x0, x1, z0: z1, z1: area.z1 },
  ].filter((part) => part.x1 - part.x0 > 1e-3 && part.z1 - part.z0 > 1e-3)
}

function split(area: Rect): Rect[] {
  const parts: Rect[] = []
  for (let x = area.x0; x < area.x1 - 1e-3;) {
    const next = Math.min(area.x1, (Math.floor(x / 24 + 1e-6) + 1) * 24)
    parts.push({ ...area, x0: x, x1: next })
    x = next
  }
  return parts
}

const voidRect = roomById(1, 'void').rects[0]
const holes = [voidRect, ...stairs.map((stair) => stair.rect)]
const near = (a: number, b: number) => Math.abs(a - b) < 0.02

export function buildStructure(materials: Materials) {
  const batch = new Batch<Finish>((key) => FINISHES[key])

  const plane = (finish: Finish, floor: Floor, area: Rect, y: number, up: boolean) => {
    for (const { x0, x1, z0, z1 } of split(area)) {
      if (up) batch.quad(finish, chunkOf(floor, x0 + 0.01), [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0])
      else batch.quad(finish, chunkOf(floor, x0 + 0.01), [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1])
    }
  }

  for (const room of rooms) {
    const base = room.floor * FLOOR_HEIGHT
    const look = lookOf(room)
    for (const area of room.rects) {
      if (room.kind === 'stairs' || room.kind === 'void') {
        if (room.floor === 1) plane(look.ceiling, 1, area, base + CEILING_HEIGHT, false)
        continue
      }
      const cut = holes.reduce<Rect[]>((parts, hole) => parts.flatMap((part) => subtract(part, hole)), [area])
      for (const part of room.floor === 1 ? cut : [area]) plane(look.floor, room.floor, part, base, true)
      for (const part of cut) plane(look.ceiling, room.floor, part, base + CEILING_HEIGHT, false)
    }
  }

  const shape = new THREE.Shape(SIMULA_POLYGON.filter(({ z }) => z < 0).concat([{ x: SIMULA_POLYGON[4].x, z: 0 }, { x: SIMULA_POLYGON[0].x, z: 0 }]).map(({ x, z }) => new THREE.Vector2(x, z)))
  const fan = THREE.ShapeUtils.triangulateShape(shape.getPoints(), [])
  const outline = shape.getPoints()
  for (const [a, b, c] of fan) {
    const corners = [outline[a], outline[b], outline[c]]
    const clockwise = THREE.ShapeUtils.area(corners) > 0
    const [p, q, r] = clockwise ? [corners[0], corners[2], corners[1]] : corners
    const chunk = chunkOf(0, 70)
    batch.quad('oakFloor', chunk, [p.x, 0, p.y], [q.x, 0, q.y], [r.x, 0, r.y], [r.x, 0, r.y])
    batch.quad('darkOak', chunk, [p.x, CEILING_HEIGHT, p.y], [r.x, CEILING_HEIGHT, r.y], [q.x, CEILING_HEIGHT, q.y], [q.x, CEILING_HEIGHT, q.y])
  }

  for (const { x0, x1, z0, z1 } of holes) {
    const chunk = chunkOf(0, (x0 + x1) / 2)
    const [low, high] = [CEILING_HEIGHT, FLOOR_HEIGHT]
    batch.quad('concrete', chunk, [x0, low, z0], [x1, low, z0], [x1, high, z0], [x0, high, z0])
    batch.quad('concrete', chunk, [x1, low, z1], [x0, low, z1], [x0, high, z1], [x1, high, z1])
    batch.quad('concrete', chunk, [x0, low, z1], [x0, low, z0], [x0, high, z0], [x0, high, z1])
    batch.quad('concrete', chunk, [x1, low, z0], [x1, low, z1], [x1, high, z1], [x1, high, z0])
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
      const chunk = chunkOf(span.floor, span.x1 + dx * ((s + e) / 2))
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
      batch.quad('glass', chunkOf(span.floor, a.x), [a.x, base + y0, a.z], [b.x, base + y0, b.z], [b.x, base + y1, b.z], [a.x, base + y1, a.z])
    }
  }

  const finishOf = (room: Room | null, other: Room | null): Finish => {
    if (!room) return other && CUBES.has(other.id) ? 'redBrick' : 'facade'
    if (room.floor === 0 && open(room) && other && CUBES.has(other.id)) return 'redBrick'
    return lookOf(room).wall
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
    return [finishOf(left, right), finishOf(right, left)]
  }

  const horizontal = (wall: Wall) => near(wall.z1, wall.z2)
  const extra = (wall: Wall, x: number, z: number) => {
    const touches = (other: { x1: number; z1: number; x2: number; z2: number }) => (near(other.x1, x) && near(other.z1, z)) || (near(other.x2, x) && near(other.z2, z))
    const straight = walls.some((other) => other !== wall && other.floor === wall.floor && horizontal(other) === horizontal(wall) && touches(other))
    const door = doors.some((entry) => entry.floor === wall.floor && Math.abs(entry.x - x) + Math.abs(entry.z - z) < entry.width / 2 + 0.03)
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
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1)
    if (length < 0.02) continue
    const before = extra(wall, wall.x1, wall.z1)
    const after = extra(wall, wall.x2, wall.z2)
    if (wall.kind === 'plaster') solid(wall, 0, CEILING_HEIGHT, before, after)
    else if (wall.kind === 'window') {
      solid(wall, 0, 0.88, before, after)
      solid(wall, 2.62, CEILING_HEIGHT, before, after)
      glazing(wall, 0.88, 2.62, 1.45, 0.06)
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
          batch.box('frame', chunkOf(wall.floor, x), x - 0.012, y, z - 0.012, x + 0.012, y + 0.9, z + 0.012)
        }
      }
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
      const stair = wall.floor === 0 ? stairs.find(({ id }) => wall.rooms.includes(id)) : null
      if (!stair) {
        balustrade(wall)
        continue
      }
      if (!horizontal(wall)) {
        panel(wall, 0, FLOOR_HEIGHT, 0.12, 'concrete', 'concrete')
        continue
      }
      const count = 12
      const chunk = chunkOf(0, (wall.x1 + wall.x2) / 2)
      const z = wall.z1
      const outward = z < (stair.rect.z0 + stair.rect.z1) / 2 ? -1 : 1
      for (let i = 0; i < count; i++) {
        const a = wall.x1 + ((wall.x2 - wall.x1) * i) / count
        const b = wall.x1 + ((wall.x2 - wall.x1) * (i + 1)) / count
        const top = (x: number) => heightAt(0, Math.min(stair.rect.x1, Math.max(stair.rect.x0, x)), (stair.rect.z0 + stair.rect.z1) / 2)
        const face = z + outward * 0.05
        const inner = z - outward * 0.05
        const [p, q] = outward < 0 ? [b, a] : [a, b]
        batch.quad('concrete', chunk, [p, 0, face], [q, 0, face], [q, top(q) + 0.16, face], [p, top(p) + 0.16, face])
        batch.quad('concrete', chunk, [q, top(q) - 0.2, inner], [p, top(p) - 0.2, inner], [p, top(p) + 0.16, inner], [q, top(q) + 0.16, inner])
        batch.quad('concrete', chunk, [a, top(a) + 0.16, z + 0.05], [b, top(b) + 0.16, z + 0.05], [b, top(b) + 0.16, z - 0.05], [a, top(a) + 0.16, z - 0.05])
        batch.quad('glass', chunk, [a, top(a) + 0.16, z], [b, top(b) + 0.16, z], [b, top(b) + 1, z], [a, top(a) + 1, z])
        for (const [low, high, half, finish] of [[1, 1.05, 0.035, 'steel']] as const) {
          batch.quad(finish, chunk, [a, top(a) + low, z + half], [b, top(b) + low, z + half], [b, top(b) + high, z + half], [a, top(a) + high, z + half])
          batch.quad(finish, chunk, [b, top(b) + low, z - half], [a, top(a) + low, z - half], [a, top(a) + high, z - half], [b, top(b) + high, z - half])
          batch.quad(finish, chunk, [a, top(a) + high, z + half], [b, top(b) + high, z + half], [b, top(b) + high, z - half], [a, top(a) + high, z - half])
        }
      }
    }
  }

  for (const stair of stairs) {
    const steps = 24
    const run = (stair.highX - stair.lowX) / steps
    const rise = FLOOR_HEIGHT / steps
    const { z0, z1 } = stair.rect
    const chunk = chunkOf(0, (stair.lowX + stair.highX) / 2)
    for (let i = 0; i < steps; i++) {
      const a = stair.lowX + run * i
      const b = a + run
      const [x0, x1] = [Math.min(a, b), Math.max(a, b)]
      const y = rise * (i + 0.5)
      batch.box('stair', chunk, x0, y - rise, z0, x1, y, z1)
      const nose = run > 0 ? [a - 0.012, a + 0.045] : [a - 0.045, a + 0.012]
      batch.box('step', chunk, nose[0], y - 0.03, z0 + 0.05, nose[1], y + 0.004, z1 - 0.05)
    }
  }

  for (const door of doors) {
    const half = door.width / 2
    const span: Span = door.alongX
      ? { floor: door.floor, x1: door.x - half, z1: door.z, x2: door.x + half, z2: door.z }
      : { floor: door.floor, x1: door.x, z1: door.z - half, x2: door.x, z2: door.z + half }
    solid(span, DOOR_HEIGHT + 0.06, CEILING_HEIGHT)
    const chunk = chunkOf(door.floor, door.x)
    const base = door.floor * FLOOR_HEIGHT
    const deep = WALL_THICKNESS / 2 + 0.02
    const post = (from: number, to: number, low: number, high: number) =>
      door.alongX
        ? batch.box('frame', chunk, door.x + from, base + low, door.z - deep, door.x + to, base + high, door.z + deep)
        : batch.box('frame', chunk, door.x - deep, base + low, door.z + from, door.x + deep, base + high, door.z + to)
    post(-half, -half + 0.05, 0, DOOR_HEIGHT)
    post(half - 0.05, half, 0, DOOR_HEIGHT)
    post(-half, half, DOOR_HEIGHT, DOOR_HEIGHT + 0.06)
  }

  const services = (floor: Floor, x0: number, x1: number, z: number) => {
    const y = floor * FLOOR_HEIGHT + CEILING_HEIGHT
    for (const part of split({ x0, x1, z0: 0, z1: 0 })) {
      const chunk = chunkOf(floor, part.x0 + 0.01)
      batch.box('frame', chunk, part.x0, y - 0.22, z + 0.9, part.x1, y - 0.2, z + 1.15)
      batch.box('frame', chunk, part.x0, y - 0.22, z + 0.9, part.x1, y - 0.14, z + 0.915)
      batch.box('frame', chunk, part.x0, y - 0.22, z + 1.135, part.x1, y - 0.14, z + 1.15)
      for (let i = 0; i < 10; i++) {
        const [a0, a1] = [(i / 10) * Math.PI * 2, ((i + 1) / 10) * Math.PI * 2]
        const at = (angle: number): [number, number] => [y - 0.24 + Math.sin(angle) * 0.17, z + 0.42 + Math.cos(angle) * 0.17]
        const [ya, za] = at(a0)
        const [yb, zb] = at(a1)
        batch.quad('frame', chunk, [part.x0, ya, za], [part.x1, ya, za], [part.x1, yb, zb], [part.x0, yb, zb])
      }
      for (let x = Math.ceil(part.x0 / 2.5) * 2.5; x < part.x1; x += 2.5) {
        batch.box('frame', chunk, x, y - 0.43, z + 0.24, x + 0.03, y, z + 0.6)
        batch.box('frame', chunk, x, y - 0.24, z + 0.88, x + 0.03, y, z + 0.9)
      }
    }
  }
  for (const id of ['corridor0', 'corridor1'] as const) {
    const room = roomById(id === 'corridor0' ? 0 : 1, id)
    const [area] = room.rects
    services(room.floor, area.x0 + 0.1, area.x1 - 0.1, area.z0)
    services(room.floor, area.x0 + 0.1, area.x1 - 0.1, area.z0 + 2.6)
  }
  for (const id of ['entrance', 'canteen', 'foyer']) for (const { x0, x1, z0, z1 } of roomById(0, id).rects) for (let z = z0 + 1.4; z < z1 - 1.6; z += 3.4) if (id !== 'canteen' || x0 < voidRect.x0 - 3) services(0, x0 + 0.1, id === 'canteen' ? voidRect.x0 : x1 - 0.1, z)
  return batch.meshes(materials)
}

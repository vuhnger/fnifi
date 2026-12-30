import { TAU, closest, distance } from '../common/math.ts'
import { breachPlans } from './breachPlans.ts'
import { SIMULA_POLYGON, doorPlans, rooms, stairs } from './plan.ts'
import { isInPond } from './pond.ts'
import { pubHeightAt } from './pub.ts'
import type { Floor, Rect, Room, Stair } from './shapes.ts'
import { UNDERGROUND, mirrored, undergroundRooms } from './underground.ts'
import { isInReplica } from './terminals.ts'
import { isInSpace, spaceHeightAt } from './universe.ts'

export { SIMULA_POLYGON, rooms, stairs } from './plan.ts'
export type { Floor, Rect, Room, RoomKind, Stair } from './shapes.ts'

export const FLOOR_HEIGHT = 4
export const CEILING_HEIGHT = 3.2
export const WALL_THICKNESS = 0.18
const SPIRAL_CORE = 0.3
const BREACH_WIDTH = 1.3

export type WallKind = 'plaster' | 'partition' | 'window' | 'ribbon' | 'glass' | 'rail' | 'counter' | 'entrance'
export type Wall = { floor: Floor; x1: number; z1: number; x2: number; z2: number; kind: WallKind; rooms: [string, string] }

export const measureWall = ({ x1, z1, x2, z2 }: Pick<Wall, 'x1' | 'z1' | 'x2' | 'z2'>) => Math.hypot(x2 - x1, z2 - z1)
export type Opening = { floor: Floor; x: number; z: number; alongX: boolean; width: number }
type Passage = Opening & { id: number; opensNight: number; rooms: [string, string] }
export type Door = Passage & { kind: 'single' | 'double' | 'lift'; needsCard: boolean }
export type Breach = Passage & { walledDoor: number | null }

export const floors: Floor[] = [...new Set(rooms.map(({ floor }) => floor))].sort((a, b) => a - b)

export const roomById = (floor: Floor, id: string) => rooms.find((entry) => entry.floor === floor && entry.id === id)!

const SOLID = new Set(['stairs', 'shaft', 'void'])
export const isSolid = ({ kind }: Room) => SOLID.has(kind)
const OPEN_PLAN = [
  ['entrance', 'corridor0'],
  ['corridor1', 'mezzanine'],
]
const GLASS_FRONTS = new Set(['java', 'logo', 'terminal', 'scheme', 'eta', 'epsilon', 'delta', 'gamma', 'beta', 'alfa', 'r40', 'r2161', 'canteen'])
const GLASS_FACADES = new Set(['corridor0', 'corridor1', 'entrance', 'canteen', 'void', 'mezzanine', 'west', 'cross', 'knhBridge', 'stairA', 'stairB', 'stairN', 'stairC', 'stairD', 'stairE', 'stairhall', 'eastStairhall', 'corridor2'])
const HALLS = ['corridor0', 'corridor1', 'corridor2', 'west']
const LEDGES = ['corridor1', 'mezzanine', 'stairA', 'stairB', 'stairN', 'stairC']

export const contains = (area: Rect, x: number, z: number) => x >= area.x0 && x < area.x1 && z >= area.z0 && z < area.z1

function polygonContains(polygon: { x: number; z: number }[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

const roomAreas = Map.groupBy(rooms.flatMap((room) => room.rects.map((area) => ({ room, area }))), ({ room }) => room.floor)

export function roomAt(floor: Floor, x: number, z: number): Room | null {
  let found: Room | null = null
  for (const { room, area } of roomAreas.get(floor) ?? []) {
    if (!contains(area, x, z)) continue
    if (isSolid(room)) return room
    found = room
  }
  if (!found && floor === 0 && polygonContains(SIMULA_POLYGON, x, z)) return roomById(0, 'simula')
  return found
}

export const isUndergroundRoom = (room: Room | null) => room !== null && undergroundRooms.includes(room)
export const isUnderground = ({ floor, x, z }: { floor: Floor; x: number; z: number }) => floor === UNDERGROUND || (floor === UNDERGROUND + 1 && isUndergroundRoom(roomAt(floor, x, z)))
export const isOutOfReach = (body: { floor: Floor; x: number; z: number }) => isInSpace(body) || isInPond(body) || isInReplica(body) || isUnderground(body)

type Side = Room | 'outside' | 'solid'

function outerWall(room: Room): WallKind {
  if (room.floor < 0 || room.kind === 'shaft') return 'plaster'
  return GLASS_FACADES.has(room.id) ? 'glass' : 'window'
}

function stairWall(stair: Stair, floor: Floor, alongX: boolean, x: number, z: number): WallKind | null {
  if (stair.isSpiral) return floor === stair.floor ? 'plaster' : 'rail'
  const mouth = floor === stair.floor ? stair.low : stair.high
  const crosses = stair.axis === 'x' ? !alongX && Math.abs(mouth - x) < 0.01 : alongX && Math.abs(mouth - z) < 0.01
  if (crosses) return null
  return stair.isEnclosed ? 'plaster' : 'rail'
}

const isOutdoor = (side: Side) => typeof side !== 'string' && side.kind === 'outdoor'

function edgeWall(a: Side, b: Side): WallKind | null {
  const [edge, inner] = isOutdoor(a) || (typeof a === 'string' && !isOutdoor(b)) ? [a, b] : [b, a]
  if (typeof inner === 'string') return isOutdoor(edge) ? 'rail' : null
  if (isOutdoor(inner)) return 'rail'
  return edge === 'solid' ? 'plaster' : outerWall(inner)
}

function wallKind(a: Side, b: Side, alongX: boolean, x: number, z: number): WallKind | null {
  if (typeof a !== 'string' && a.id === 'escape' && !alongX) return 'ribbon'
  if (typeof a === 'string' || typeof b === 'string' || isOutdoor(a) || isOutdoor(b)) return edgeWall(a, b)
  const has = (id: string) => a.id === id || b.id === id
  if (OPEN_PLAN.some(([first, second]) => has(first) && has(second))) return null
  if (a.kind === 'stairs' || b.kind === 'stairs') return stairWall(stairs.find((entry) => has(entry.id))!, a.floor, alongX, x, z)
  if (has('void')) return LEDGES.some(has) ? 'rail' : has('java') ? 'partition' : 'plaster'
  if (has('reception') && has('corridor0')) return 'counter'
  if (HALLS.some(has) && (GLASS_FRONTS.has(a.id) || GLASS_FRONTS.has(b.id))) return 'partition'
  return 'plaster'
}

function traceWalls(floor: Floor): Wall[] {
  const floorRooms = rooms.filter((entry) => entry.floor === floor)
  const unique = (values: number[]) => [...new Set(values.map((value) => Math.round(value * 1e4) / 1e4))].sort((a, b) => a - b)
  const xs = unique(floorRooms.flatMap((entry) => entry.rects.flatMap((area) => [area.x0, area.x1])))
  const zs = unique(floorRooms.flatMap((entry) => entry.rects.flatMap((area) => [area.z0, area.z1])))
  const at = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= zs.length - 1) return null
    const x = (xs[i] + xs[i + 1]) / 2
    const z = (zs[j] + zs[j + 1]) / 2
    const match = floorRooms.filter((entry) => entry.rects.some((area) => contains(area, x, z)))
    return match.find(isSolid) ?? match[0] ?? null
  }
  const outside = new Set<string>()
  const queue = [[-1, -1]]
  while (queue.length) {
    const [i, j] = queue.pop()!
    if (i < -1 || j < -1 || i > xs.length - 1 || j > zs.length - 1 || outside.has(`${i},${j}`) || at(i, j)) continue
    outside.add(`${i},${j}`)
    queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  const side = (i: number, j: number): Side => at(i, j) ?? (outside.has(`${i},${j}`) ? 'outside' : 'solid')
  const id = (entry: Side) => (typeof entry === 'string' ? '' : entry.id)
  const walls: Wall[] = []
  const push = (wall: Wall) => {
    const last = walls.at(-1)
    const joined =
      last && last.kind === wall.kind && last.x2 === wall.x1 && last.z2 === wall.z1 && (last.x1 === wall.x2 || last.z1 === wall.z2) && last.rooms[0] === wall.rooms[0] && last.rooms[1] === wall.rooms[1]
    if (joined) {
      last.x2 = wall.x2
      last.z2 = wall.z2
    } else walls.push(wall)
  }
  const emit = (a: Side, b: Side, alongX: boolean, x1: number, z1: number, x2: number, z2: number) => {
    if (a === b) return
    const kind = wallKind(a, b, alongX, x1, z1)
    if (kind) push({ floor, x1, z1, x2, z2, kind, rooms: [id(a), id(b)] })
  }
  for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length - 1; i++) emit(side(i, j - 1), side(i, j), true, xs[i], zs[j], xs[i + 1], zs[j])
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < zs.length - 1; j++) emit(side(i - 1, j), side(i, j), false, xs[i], zs[j], xs[i], zs[j + 1])
  if (floor !== 0) return walls
  const north = SIMULA_POLYGON
  const slanted = [0, 1, 2].map((i): Wall => ({ floor, x1: north[i].x, z1: i === 0 ? 0 : north[i].z, x2: north[i + 1].x, z2: north[i + 1].z, kind: 'plaster', rooms: ['simula', ''] }))
  return walls.filter((wall) => !(wall.z1 === 0 && wall.z2 === 0 && wall.rooms.includes('simula'))).concat(slanted)
}

export const doors: Door[] = []
export const breaches: Breach[] = []
export const walls: Wall[] = floors.flatMap(traceWalls)

function carve({ floor, x, z, alongX, width }: Opening) {
  const half = width / 2
  const index = walls.findIndex((wall) => {
    if (wall.floor !== floor) return false
    const horizontal = Math.abs(wall.z1 - wall.z2) < 1e-6
    if (horizontal !== alongX) return false
    return alongX
      ? Math.abs(wall.z1 - z) < 0.01 && wall.x1 <= x - half && wall.x2 >= x + half
      : Math.abs(wall.x1 - x) < 0.01 && wall.z1 <= z - half && wall.z2 >= z + half
  })
  if (index < 0) throw new Error(`Door at ${floor}:${x},${z} does not fit a wall`)
  const wall = walls[index]
  const before = { ...wall, ...(alongX ? { x2: x - half } : { z2: z - half }) }
  const after = { ...wall, ...(alongX ? { x1: x + half } : { z1: z + half }) }
  walls.splice(index, 1, before, after)
  return { ...wall, ...(alongX ? { x1: before.x2, x2: after.x1 } : { z1: before.z2, z2: after.z1 }) }
}

for (const { floor, x, z, alongX, kind, width, opensNight, needsCard = false } of doorPlans) {
  const opening: Opening = { floor, x, z, alongX, width: width ?? (kind === 'double' ? 1.9 : 1.05) }
  const removed = carve(opening)
  if (kind === 'revolving') walls.push({ ...removed, kind: 'entrance' })
  else if (kind !== 'open') doors.push({ ...opening, id: doors.length, kind, opensNight: opensNight ?? 1, needsCard, rooms: removed.rooms })
}

for (const { walledRoom, ...place } of breachPlans) {
  const opening: Opening = { ...place, width: BREACH_WIDTH }
  const { rooms } = carve(opening)
  const walled = doors.find((door) => door.floor === place.floor && walledRoom !== undefined && door.rooms.includes(walledRoom))
  breaches.push({ ...opening, id: doors.length + breaches.length, opensNight: Infinity, rooms, walledDoor: walled?.id ?? null })
}

export const CARD_DOOR = doors.find(({ needsCard }) => needsCard)!
export const descents = doors.filter(({ floor, rooms: sides }) => floor === UNDERGROUND + 1 && sides.some((id) => isUndergroundRoom(roomById(floor, id)))).map(({ id }) => id)
export const listSides = ({ floor, x, z, alongX }: Opening, away: number) => [-away, away].map((step) => ({ floor, x: x + (alongX ? 0 : step), z: z + (alongX ? step : 0) }))
const thresholds = descents
  .map((id) => doors[id])
  .flatMap((door) => listSides(door, 1.1))
  .filter((spot) => !isUnderground(spot))
export const thresholdAbove = (body: { x: number; z: number }) => closest(thresholds, (spot) => distance(spot, body))!

export const passages: readonly (Door | Breach)[] = [...doors, ...breaches]

for (const stair of stairs.filter(({ isSpiral }) => isSpiral)) {
  const { x, z } = spiralCenter(stair)
  const rail = { kind: 'rail' as const, rooms: [stair.id, stair.id] as [string, string] }
  walls.push({ ...rail, floor: stair.floor, x1: x - SPIRAL_CORE, z1: z, x2: stair.rect.x1, z2: z })
  walls.push({ ...rail, floor: stair.floor + 1, x1: x, z1: z - SPIRAL_CORE, x2: x, z2: stair.rect.z1 })
}

export const EXIT = { floor: 0, x: 98.35, z: 19.4 }
export const INWARD_YAW = Math.PI
export const insideExit = (depth: number) => ({ ...EXIT, z: EXIT.z - depth })
export const START = insideExit(6)
const EVERY_NIGHT = [1, Infinity]
export const MACHINE = { floor: 0, x: 123.75, z: 5, yaw: Math.PI / 2, nights: EVERY_NIGHT }
export const MACHINES = [
  MACHINE,
  { floor: 1, x: 53, z: 13.15, yaw: 0, nights: EVERY_NIGHT },
  { floor: 2, x: 98.35, z: 12.4, yaw: Math.PI / 2, nights: [3, Infinity] },
  { floor: 0, x: -23.45, z: -11, yaw: Math.PI / 2, nights: [2, 2] },
  { floor: 3, x: -23.45, z: -11, yaw: Math.PI / 2, nights: [3, 3] },
  { floor: 6, x: -23.45, z: -11, yaw: Math.PI / 2, nights: [4, 4] },
  { floor: 9, x: -23.45, z: -19, yaw: Math.PI / 2, nights: [5, Infinity] },
]
export const LOTTERY_PANEL = { y: 1.05, ahead: 0.4, buttons: { return: 0.25, ticket: 0.36 } } as const
export const isMachineOn = (night: number, { nights: [from, to] }: (typeof MACHINES)[number]) => night >= from && night <= to
export const MICROWAVE = { floor: 0, x: 128.35, y: 0.92, z: 2.4, yaw: 0 } as const
export const SOCKS = { floor: MICROWAVE.floor, x: MICROWAVE.x - 1, y: MICROWAVE.y, z: MICROWAVE.z + 0.08 }
export const FILAMENT_PRINTER = { floor: 2, x: 129.93, y: 0.74, z: -0.6 } as const
export const PRINT_BED = { ...FILAMENT_PRINTER, y: FILAMENT_PRINTER.y + 0.1, z: FILAMENT_PRINTER.z + 0.06 }
export const NEST = { floor: 1, x: -18.2, z: 2.6 }

export function getOutline(area: readonly { rects: readonly Rect[] }[], margin = 0.5): Rect {
  const rects = area.flatMap((entry) => entry.rects)
  return {
    x0: Math.min(...rects.map(({ x0 }) => x0)) - margin,
    x1: Math.max(...rects.map(({ x1 }) => x1)) + margin,
    z0: Math.min(...rects.map(({ z0 }) => z0)) - margin,
    z1: Math.max(...rects.map(({ z1 }) => z1)) + margin,
  }
}

export const bounds = getOutline(rooms)

export const servesFloor = (stair: Stair, floor: Floor) => floor === stair.floor || floor === stair.floor + 1

export function stairAt(floor: Floor, x: number, z: number): Stair | null {
  return stairs.find((stair) => servesFloor(stair, floor) && x >= stair.rect.x0 && x <= stair.rect.x1 && z >= stair.rect.z0 && z <= stair.rect.z1) ?? null
}

const SPIRAL_SWEEP = Math.PI * 1.5
export function spiralCenter({ rect }: Stair) {
  return { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }
}

export function spiralPoint(stair: Stair, progress: number, radius: number) {
  const { x, z } = spiralCenter(stair)
  return { x: x - Math.sin(progress * SPIRAL_SWEEP) * radius, z: z + Math.cos(progress * SPIRAL_SWEEP) * radius }
}

function spiralProgress(stair: Stair, floor: Floor, x: number, z: number) {
  const center = spiralCenter(stair)
  const turned = (Math.atan2(center.x - x, z - center.z) + TAU) % TAU
  return turned > SPIRAL_SWEEP ? floor - stair.floor : turned / SPIRAL_SWEEP
}

function stairProgress(stair: Stair, floor: Floor, x: number, z: number) {
  if (stair.isSpiral) return spiralProgress(stair, floor, x, z)
  const along = stair.axis === 'x' ? x : z
  return Math.min(1, Math.max(0, (along - stair.low) / (stair.high - stair.low)))
}

export function stairMouth(stair: Stair, floor: Floor, distance = 0.6) {
  if (stair.isSpiral) return { x: (spiralCenter(stair).x + stair.rect.x1) / 2, z: stair.rect.z1 + distance }
  const uphill = Math.sign(stair.high - stair.low)
  const along = floor === stair.floor ? stair.low - uphill * distance : stair.high + uphill * distance
  const { rect } = stair
  return stair.axis === 'x' ? { x: along, z: (rect.z0 + rect.z1) / 2 } : { x: (rect.x0 + rect.x1) / 2, z: along }
}

function pubStepAt(floor: Floor, x: number, z: number) {
  if (floor === UNDERGROUND) return pubHeightAt(mirrored(x), z)
  return floor < 0 ? pubHeightAt(x, z) : 0
}

export function heightAt(floor: Floor, x: number, z: number) {
  if (isInSpace({ floor })) return floor * FLOOR_HEIGHT + spaceHeightAt({ x, z })
  if (isInReplica({ floor })) return floor * FLOOR_HEIGHT
  const stair = stairAt(floor, x, z)
  return (stair ? stair.floor + stairProgress(stair, floor, x, z) : floor) * FLOOR_HEIGHT + pubStepAt(floor, x, z)
}

export const headroomAt = (floor: Floor, x: number, z: number) => (floor < 0 ? CEILING_HEIGHT - pubStepAt(floor, x, z) : Infinity)

export function floorAt(floor: Floor, x: number, z: number): Floor {
  const stair = stairAt(floor, x, z)
  return stair ? stair.floor + Number(stairProgress(stair, floor, x, z) > 0.5) : floor
}

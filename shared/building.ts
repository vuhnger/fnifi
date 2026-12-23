export const FLOOR_HEIGHT = 4
export const CEILING_HEIGHT = 3.2
export const WALL_THICKNESS = 0.18

const METERS_PER_PIXEL = 0.085
const ORIGIN_X = 347
const ORIGIN_Y = [813, 420] as const

export type Floor = 0 | 1
export type Rect = { x0: number; z0: number; x1: number; z1: number }
export type WallKind = 'plaster' | 'partition' | 'window' | 'glass' | 'rail' | 'counter'
export type RoomKind = 'corridor' | 'seminar' | 'library' | 'auditorium' | 'canteen' | 'kitchen' | 'office' | 'group' | 'wardrobe' | 'lounge' | 'stairs' | 'void' | 'shaft' | 'nest' | 'print' | 'terminal'

export type Room = { id: string; name: string; floor: Floor; kind: RoomKind; rects: Rect[]; number?: string }
export type Wall = { floor: Floor; x1: number; z1: number; x2: number; z2: number; kind: WallKind; rooms: [string, string] }
export type Opening = { floor: Floor; x: number; z: number; alongX: boolean; width: number }
export type Door = Opening & { id: number; double: boolean; opensNight: number; rooms: [string, string] }
export type Stair = { id: string; rect: Rect; lowX: number; highX: number }

const px = (x: number) => (x - ORIGIN_X) * METERS_PER_PIXEL
const py = (floor: Floor, y: number) => (y - ORIGIN_Y[floor]) * METERS_PER_PIXEL

function rect(floor: Floor, [x0, y0, x1, y1]: number[]): Rect {
  return { x0: px(x0), z0: py(floor, y0), x1: px(x1), z1: py(floor, y1) }
}

function room(floor: Floor, id: string, name: string, kind: RoomKind, boxes: number[][], number?: string): Room {
  return { id, name, floor, kind, rects: boxes.map((box) => rect(floor, box)), number }
}

export const rooms: Room[] = [
  room(0, 'shell', 'Shell', 'seminar', [[347, 813, 456, 967]], '1456'),
  room(0, 'sed', 'Sed', 'seminar', [[456, 813, 592, 967]], '1454'),
  room(0, 'scheme', 'Scheme', 'group', [[592, 894, 647, 967]], '1251'),
  room(0, 'kollokvie', 'Kollokvierom', 'group', [[647, 894, 774, 967]]),
  room(0, 'library', 'Informatikkbiblioteket', 'library', [[592, 813, 1080, 894], [774, 894, 1080, 967]], '1449'),
  room(0, 'foyer', 'Foajé', 'lounge', [[1080, 881, 1211, 967]]),
  room(0, 'simula', 'Simula', 'auditorium', [[1080, 813, 1361, 881]], '1423'),
  room(0, 'reception', 'Resepsjon', 'office', [[1211, 881, 1361, 967]]),
  room(0, 'entrance', 'Hovedinngang', 'corridor', [[1361, 833, 1511, 967]]),
  room(0, 'corridor0', 'Korridor', 'corridor', [[347, 967, 1733, 1022]]),
  room(0, 'canteen', 'Kantine', 'canteen', [[1733, 833, 1905, 1022]]),
  room(0, 'smalltalk', 'Smalltalk', 'seminar', [[1511, 669, 1733, 790], [1511, 790, 1551, 864]], '1416'),
  room(0, 'kitchen', 'Kjøkken', 'kitchen', [[1551, 790, 1733, 890]]),
  room(0, 'wardrobe', 'Garderobe', 'wardrobe', [[1511, 864, 1551, 967], [1551, 890, 1733, 967]]),
  room(0, 'stairA', 'Trapp', 'stairs', [[886, 997, 993, 1022]]),
  room(0, 'stairB', 'Trapp', 'stairs', [[1522, 997, 1637, 1022]]),

  room(1, 'corridor1', 'Korridor', 'corridor', [[347, 568, 1655, 629]]),
  room(1, 'postscript', 'Postscript', 'seminar', [[347, 420, 444, 568]], '2458'),
  room(1, 'perl', 'Perl', 'seminar', [[444, 420, 525, 568]], '2453'),
  room(1, 'pascal', 'Pascal', 'seminar', [[525, 420, 627, 568]], '2452'),
  room(1, 'modula', 'Modula', 'terminal', [[627, 420, 792, 500]], '2443'),
  room(1, 'copy', 'Kopirom', 'print', [[627, 500, 710, 568]]),
  room(1, 'nook', 'Sittegruppe', 'lounge', [[710, 500, 792, 568]]),
  room(1, 'logo', 'Logo', 'seminar', [[792, 420, 926, 568]], '2438'),
  room(1, 'terminal', 'Terminalstue', 'terminal', [[926, 420, 1069, 568]]),
  room(1, 'lisp', 'Lisp', 'seminar', [[1069, 420, 1205, 568]], '2428'),
  room(1, 'coffee', 'Kaffekrok', 'lounge', [[1205, 420, 1237, 568]]),
  room(1, 'java', 'Java', 'seminar', [[1237, 420, 1357, 568]], '2423'),
  room(1, 'meeting', 'Møterom', 'office', [[1357, 420, 1508, 568]]),
  room(1, 'office', 'Administrasjon', 'office', [[1508, 420, 1655, 568]]),
  room(1, 'mezzanine', 'Mesanin', 'lounge', [[1655, 440, 1760, 590], [1655, 590, 1905, 629]]),
  room(1, 'void', '', 'void', [[1760, 440, 1905, 590]]),
  room(1, 'stairA', 'Trapp', 'stairs', [[886, 604, 993, 629]]),
  room(1, 'stairB', 'Trapp', 'stairs', [[1522, 604, 1637, 629]]),
  room(1, 'bridge', 'Gangbro', 'corridor', [[314, 568, 347, 600]]),
  room(1, 'west', 'Vestfløyen', 'corridor', [[87, 491, 314, 600]]),
  room(1, 'elevator', 'Heis', 'shaft', [[270, 491, 314, 550]]),
  room(1, 'python', 'Python', 'terminal', [[6, 420, 87, 600]], '2269'),
  room(1, 'nest', 'Lager', 'nest', [[87, 420, 168, 491]]),
  room(1, 'prolog', 'Prolog', 'seminar', [[168, 420, 314, 491]], '2465'),
  room(1, 'epsilon', 'Epsilon', 'group', [[87, 600, 144, 645]], '2166'),
  room(1, 'delta', 'Delta', 'group', [[144, 600, 201, 645]], '2164'),
  room(1, 'beta', 'Beta', 'group', [[201, 600, 258, 645]], '2255'),
  room(1, 'alfa', 'Alfa', 'group', [[258, 600, 314, 645]], '2240'),
]

export const roomById = (floor: Floor, id: string) => rooms.find((entry) => entry.floor === floor && entry.id === id)!

const OPEN_PLAN = [
  ['entrance', 'corridor0'],
  ['corridor0', 'canteen'],
  ['corridor1', 'mezzanine'],
  ['corridor1', 'nook'],
  ['corridor1', 'coffee'],
  ['bridge', 'west'],
]
const GLASS_FRONTS = new Set(['java', 'meeting', 'logo', 'terminal', 'scheme', 'kollokvie', 'epsilon', 'delta', 'beta', 'alfa'])
const GLASS_FACADES = new Set(['corridor0', 'corridor1', 'entrance', 'canteen', 'void', 'mezzanine', 'bridge', 'stairA', 'stairB'])

export const stairs: Stair[] = [
  { id: 'stairA', rect: rect(0, [886, 997, 993, 1022]), lowX: px(993), highX: px(886) },
  { id: 'stairB', rect: rect(0, [1522, 997, 1637, 1022]), lowX: px(1522), highX: px(1637) },
]

export const SIMULA_POLYGON = [
  [1080, 881],
  [1080, 742],
  [1316, 675],
  [1361, 813],
  [1361, 881],
].map(([x, y]) => ({ x: px(x), z: py(0, y) }))

const contains = (area: Rect, x: number, z: number) => x > area.x0 && x < area.x1 && z > area.z0 && z < area.z1

function polygonContains(polygon: { x: number; z: number }[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

export function roomAt(floor: Floor, x: number, z: number): Room | null {
  let found: Room | null = null
  for (const entry of rooms) {
    if (entry.floor !== floor || !entry.rects.some((area) => contains(area, x, z))) continue
    if (entry.kind === 'stairs' || entry.kind === 'shaft' || entry.kind === 'void') return entry
    found = entry
  }
  if (!found && floor === 0 && polygonContains(SIMULA_POLYGON, x, z)) return roomById(0, 'simula')
  return found
}

function wallKind(a: Room | null, b: Room | null, alongX: boolean, x: number): WallKind | null {
  if (!a || !b) {
    const inner = a ?? b
    return inner && GLASS_FACADES.has(inner.id) ? 'glass' : 'window'
  }
  const has = (id: string) => a.id === id || b.id === id
  if (OPEN_PLAN.some(([first, second]) => has(first) && has(second))) return null
  if (a.kind === 'stairs' || b.kind === 'stairs') {
    const stair = stairs.find((entry) => has(entry.id))!
    const open = a.floor === 0 ? stair.lowX : stair.highX
    return !alongX && Math.abs(open - x) < 0.01 ? null : 'rail'
  }
  if (a.kind === 'void' || b.kind === 'void') return 'rail'
  if (has('reception') && has('corridor0')) return 'counter'
  if ((has('corridor1') || has('corridor0') || has('west')) && (GLASS_FRONTS.has(a.id) || GLASS_FRONTS.has(b.id))) return 'partition'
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
    return match.find((entry) => ['stairs', 'shaft', 'void'].includes(entry.kind)) ?? match[0] ?? null
  }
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
  const emit = (a: Room | null, b: Room | null, alongX: boolean, x1: number, z1: number, x2: number, z2: number) => {
    if (a === b) return
    const kind = wallKind(a, b, alongX, x1)
    if (kind) push({ floor, x1, z1, x2, z2, kind, rooms: [a?.id ?? '', b?.id ?? ''] })
  }
  for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length - 1; i++) emit(at(i, j - 1), at(i, j), true, xs[i], zs[j], xs[i + 1], zs[j])
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < zs.length - 1; j++) emit(at(i - 1, j), at(i, j), false, xs[i], zs[j], xs[i], zs[j + 1])
  if (floor === 1) return walls
  const north = SIMULA_POLYGON
  const slanted = [0, 1, 2].map((i): Wall => ({ floor, x1: north[i].x, z1: i === 0 ? 0 : north[i].z, x2: north[i + 1].x, z2: north[i + 1].z, kind: 'plaster', rooms: ['simula', ''] }))
  return walls.filter((wall) => !(wall.z1 === 0 && wall.z2 === 0 && wall.rooms.includes('simula'))).concat(slanted)
}

type DoorSpec = [floor: Floor, x: number, y: number, alongX: boolean, kind: 'single' | 'double' | 'open', width?: number, opensNight?: number]

const DOOR_SPECS: DoorSpec[] = [
  [0, 430, 967, true, 'single'],
  [0, 456, 860, false, 'single'],
  [0, 560, 967, true, 'single'],
  [0, 592, 850, false, 'single'],
  [0, 620, 967, true, 'single'],
  [0, 750, 967, true, 'single'],
  [0, 850, 967, true, 'open', 5],
  [0, 1080, 925, false, 'single'],
  [0, 1180, 967, true, 'double'],
  [0, 1145, 881, true, 'double'],
  [0, 1361, 850, false, 'double'],
  [0, 1361, 925, false, 'single'],
  [0, 1511, 848, false, 'double'],
  [0, 1511, 925, false, 'single'],
  [0, 1690, 967, true, 'double'],
  [0, 1600, 890, true, 'single'],
  [0, 1640, 790, true, 'single'],
  [0, 1733, 862, false, 'double'],
  [1, 420, 568, true, 'single'],
  [1, 500, 568, true, 'single'],
  [1, 525, 480, false, 'single'],
  [1, 605, 568, true, 'single'],
  [1, 690, 568, true, 'single'],
  [1, 750, 500, true, 'single'],
  [1, 792, 460, false, 'single'],
  [1, 825, 568, true, 'single'],
  [1, 950, 568, true, 'single'],
  [1, 1045, 568, true, 'single'],
  [1, 1069, 480, false, 'single'],
  [1, 1180, 568, true, 'single'],
  [1, 1260, 568, true, 'single'],
  [1, 1357, 500, false, 'single'],
  [1, 1480, 568, true, 'single'],
  [1, 1540, 568, true, 'single'],
  [1, 1655, 500, false, 'double'],
  [1, 347, 584, false, 'double', undefined, 2],
  [1, 87, 545, false, 'single'],
  [1, 87, 455, false, 'single'],
  [1, 130, 491, true, 'single'],
  [1, 200, 491, true, 'single'],
  [1, 130, 600, true, 'single'],
  [1, 187, 600, true, 'single'],
  [1, 244, 600, true, 'single'],
  [1, 300, 600, true, 'single'],
]

export const doors: Door[] = []
export const walls: Wall[] = [...traceWalls(0), ...traceWalls(1)]

for (const [floor, x, y, alongX, kind, width, opensNight] of DOOR_SPECS) {
  const opening: Opening = { floor, x: px(x), z: py(floor, y), alongX, width: width ?? (kind === 'double' ? 1.9 : 1.05) }
  const half = opening.width / 2
  const index = walls.findIndex((wall) => {
    if (wall.floor !== floor) return false
    const horizontal = Math.abs(wall.z1 - wall.z2) < 1e-6
    if (horizontal !== alongX) return false
    return alongX
      ? Math.abs(wall.z1 - opening.z) < 0.01 && wall.x1 <= opening.x - half && wall.x2 >= opening.x + half
      : Math.abs(wall.x1 - opening.x) < 0.01 && wall.z1 <= opening.z - half && wall.z2 >= opening.z + half
  })
  if (index < 0) throw new Error(`Door at ${floor}:${x},${y} does not fit a wall`)
  const wall = walls[index]
  const before = { ...wall, ...(alongX ? { x2: opening.x - half } : { z2: opening.z - half }) }
  const after = { ...wall, ...(alongX ? { x1: opening.x + half } : { z1: opening.z + half }) }
  walls.splice(index, 1, before, after)
  if (kind !== 'open') doors.push({ ...opening, id: doors.length, double: kind === 'double', opensNight: opensNight ?? 1, rooms: wall.rooms })
}

export const EXIT = { floor: 0 as Floor, x: px(1436), z: py(0, 833) + 0.1 }
export const START = { floor: 0 as Floor, x: px(1436), z: py(0, 880) }
export const MACHINE = { floor: 0 as Floor, x: px(1733) + 0.55, z: py(0, 925), yaw: Math.PI / 2 }
export const NEST = { floor: 1 as Floor, x: px(140), z: py(1, 440) }

export const bounds = { x0: px(6) - 0.5, x1: px(1905) + 0.5, z0: py(0, 669) - 0.5, z1: py(1, 645) + 0.5 }

export function stairAt(x: number, z: number): Stair | null {
  return stairs.find((stair) => x >= stair.rect.x0 && x <= stair.rect.x1 && z >= stair.rect.z0 && z <= stair.rect.z1) ?? null
}

export const stairProgress = (stair: Stair, x: number) => Math.min(1, Math.max(0, (x - stair.lowX) / (stair.highX - stair.lowX)))

export function heightAt(floor: Floor, x: number, z: number) {
  const stair = stairAt(x, z)
  return stair ? stairProgress(stair, x) * FLOOR_HEIGHT : floor * FLOOR_HEIGHT
}

export function floorAt(floor: Floor, x: number, z: number): Floor {
  const stair = stairAt(x, z)
  if (!stair) return floor
  return stairProgress(stair, x) > 0.5 ? 1 : 0
}

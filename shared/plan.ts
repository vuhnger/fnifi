export type Floor = number
export type Rect = { x0: number; z0: number; x1: number; z1: number }
export type RoomKind =
  | 'corridor'
  | 'seminar'
  | 'library'
  | 'auditorium'
  | 'canteen'
  | 'kitchen'
  | 'office'
  | 'group'
  | 'wardrobe'
  | 'lounge'
  | 'toilet'
  | 'stairs'
  | 'void'
  | 'shaft'
  | 'nest'
  | 'print'
  | 'terminal'
export type Room = { id: string; name: string; floor: Floor; kind: RoomKind; rects: Rect[]; number?: string }
export type Stair = { id: string; floor: Floor; rect: Rect; axis: 'x' | 'z'; low: number; high: number }
export type DoorPlan = { floor: Floor; x: number; z: number; alongX: boolean; kind: 'single' | 'double' | 'open' | 'revolving'; width?: number; opensNight?: number }

type Box = [x0: number, z0: number, x1: number, z1: number]

const room = (floor: Floor, id: string, name: string, kind: RoomKind, boxes: Box[], number?: string): Room => ({
  id,
  name,
  floor,
  kind,
  rects: boxes.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1 })),
  number,
})

export const rooms: Room[] = [
  room(0, 'corridor0', 'Korridor', 'corridor', [
    [15.7, 14.4, 116.5, 19.5],
    [-8.8, 14.4, 15.7, 16.4],
    [0, 13.35, 21.65, 14.4],
    [26.55, 13.35, 34.75, 14.4],
    [41.8, 13.35, 44.3, 14.4],
    [52.2, 13.35, 73.55, 14.4],
    [26.9, 19.5, 39.3, 20.3],
    [106.6, 19.5, 118.75, 20.3],
    [116.5, 15.9, 118.75, 19.5],
  ]),
  room(0, 'shell', 'Shell', 'seminar', [[0, 0, 9.6, 13.35]], '1456'),
  room(0, 'sed', 'Sed', 'seminar', [[9.6, 0, 21.65, 13.35]], '1454'),
  room(0, 'normarc', 'Normarc', 'group', [[21.65, 0, 26.55, 7.6]], '1449'),
  room(0, 'scheme', 'Scheme', 'group', [[21.65, 7.6, 26.55, 14.4]], '1251'),
  ...[1448, 1447, 1446, 1445, 1444].map((number, index) =>
    room(0, `r${number}`, 'Grupperom', 'group', [[26.55 + index * 2.4, 0, 28.95 + index * 2.4, 5.05]], String(number)),
  ),
  room(
    0,
    'library',
    'Informatikkbiblioteket',
    'library',
    [
      [41.8, 7.6, 65, 13.35],
      [38.55, 0, 52.2, 5.05],
      [26.55, 5.05, 52.2, 7.6],
      [52.2, 1.95, 65, 7.6],
      [37.85, 7.6, 41.8, 9.7],
    ],
    '1241',
  ),
  room(0, 'r1346', 'Kontor', 'office', [[26.55, 7.6, 32.2, 10.85]], '1346'),
  room(0, 'wc1249', 'Toalett', 'toilet', [[26.55, 10.85, 27.95, 13.35]], '1249'),
  room(0, 'wc1250', 'Toalett', 'toilet', [[27.95, 10.85, 29.45, 13.35]], '1250'),
  room(0, 'lift1', 'Heis', 'shaft', [[29.45, 10.85, 32.2, 13.35]]),
  room(0, 'lobby1', 'Heishall', 'corridor', [[32.2, 7.6, 34.75, 13.35]]),
  room(0, 'coreStair1', 'Rømningstrapp', 'shaft', [[34.75, 7.6, 37.85, 14.4]]),
  room(0, 'r1243', 'Kontor', 'office', [[37.85, 9.7, 41.8, 11.95]], '1243'),
  room(0, 'r1242', 'Kontor', 'office', [[37.85, 11.95, 41.8, 14.4]], '1242'),
  room(0, 'r1330', 'Kontor', 'office', [[65, 7.6, 71.05, 10.85]], '1330'),
  room(0, 'r1234', 'Kopirom', 'print', [[65, 10.85, 68.25, 13.35]], '1234'),
  room(0, 'lift2', 'Heis', 'shaft', [[68.25, 10.85, 71.05, 13.35]]),
  room(0, 'lobby2', 'Heishall', 'corridor', [[71.05, 7.6, 73.55, 13.35]]),
  room(0, 'coreStair2', 'Rømningstrapp', 'shaft', [[73.55, 7.6, 76.65, 14.4]]),
  room(0, 'passage', 'Bakgang', 'corridor', [
    [76.65, 7.6, 78, 14.4],
    [68.9, 6, 90.25, 7.6],
  ]),
  room(0, 'wcEast', 'Toalett', 'toilet', [[78, 7.6, 80.4, 10.45]], '1324'),
  room(0, 'wcMid', 'Toalett', 'toilet', [[78, 10.45, 82, 14.4]], '1325'),
  room(0, 'wcWest', 'Toalett', 'toilet', [[82, 7.6, 85.1, 14.4]], '1328'),
  room(0, 'simula', 'Simula', 'auditorium', [[68.9, 0, 90.25, 6]], '1423'),
  room(0, 'reception', 'Resepsjon', 'office', [[85.1, 7.6, 90.25, 14.4]]),
  room(
    0,
    'entrance',
    'Vestibyle',
    'corridor',
    [
      [90.25, 1.95, 103.6, 14.4],
      [103.6, -2.3, 106.6, 4.6],
    ],
    '1219',
  ),
  room(0, 'wardrobe', 'Garderobe', 'wardrobe', [[103.6, 7.6, 107.85, 14.4]], '1216'),
  room(0, 'coreStair3', 'Rømningstrapp', 'shaft', [[107.85, 7.6, 110.95, 14.4]]),
  room(0, 'lobby3', 'Heishall', 'corridor', [[110.95, 7.6, 113.55, 14.4]]),
  room(0, 'lift3', 'Heis', 'shaft', [[113.55, 11.8, 116.5, 14.4]]),
  room(0, 'smalltalk', 'Smalltalk', 'seminar', [[104.3, -13.3, 118.3, -2.3]], '1416'),
  room(0, 'kitchen', 'Kjøkken', 'kitchen', [
    [106.6, -2.3, 119.3, 7.6],
    [103.6, 4.6, 106.6, 7.6],
    [119.3, 1.95, 123.2, 7.6],
    [113.55, 7.6, 123.2, 11.8],
    [116.5, 11.8, 123.2, 14.2],
  ]),
  room(0, 'canteen', 'Kantine', 'canteen', [
    [123.2, 1.95, 138.5, 19.5],
    [118.75, 14.2, 123.2, 19.5],
    [116.5, 14.2, 118.75, 15.9],
  ]),
  room(0, 'print1462', 'Kopirom', 'print', [[-14, 0, -5, 7.6]], '1462'),
  room(0, 'liftsN', 'Heis', 'shaft', [[-10.2, 7.6, -7.45, 14.4]]),
  room(0, 'lobbyN', 'Heishall', 'corridor', [[-7.45, 7.6, -5.15, 14.4]]),
  room(0, 'coreStairN', 'Rømningstrapp', 'shaft', [[-5.15, 7.6, -2, 14.4]]),
  room(0, 'stairA', 'Trapp', 'stairs', [[29.5, 17.8, 36.6, 20.3]]),
  room(0, 'stairB', 'Trapp', 'stairs', [[109.2, 17.8, 116.3, 20.3]]),
  room(0, 'stairN', 'Trapp', 'stairs', [[5.9, 16.4, 15.7, 19.5]]),
  room(0, 'stairC', 'Kantinetrapp', 'stairs', [[124.6, 7.6, 125.95, 14.4]]),

  room(1, 'corridor1', 'Korridor', 'corridor', [
    [15.7, 14.4, 116.5, 17.8],
    [1.8, 11.35, 5.9, 19.5],
    [5.9, 14.4, 15.7, 16.4],
    [13.3, 12.6, 19.75, 14.4],
    [37.85, 12.6, 40.4, 14.4],
    [46.7, 12.6, 64.85, 14.4],
    [64.85, 13.35, 73.55, 14.4],
    [76.65, 12.6, 103.45, 14.4],
    [116.5, 16.4, 118.8, 17.8],
    [27.3, 17.8, 39, 20.3],
    [95.7, 17.8, 97.2, 19.5],
    [107, 17.8, 118.8, 20.3],
  ]),
  room(
    1,
    'postscript',
    'Postscript',
    'seminar',
    [
      [1.8, 0.95, 9.6, 10.45],
      [1.8, 10.45, 5.9, 11.35],
    ],
    '2458',
  ),
  room(
    1,
    'perl',
    'Perl',
    'seminar',
    [
      [9.6, 0.95, 16.85, 10.45],
      [13.3, 10.45, 16.85, 12.6],
    ],
    '2453',
  ),
  room(1, 'gamma', 'Gamma', 'group', [[5.9, 10.45, 9.6, 14.4]], '2256'),
  room(1, 'beta', 'Beta', 'group', [[9.6, 10.45, 13.3, 14.4]], '2255'),
  room(
    1,
    'pascal',
    'Pascal',
    'seminar',
    [
      [16.85, 0.95, 25.95, 10.45],
      [16.85, 10.45, 19.75, 12.6],
    ],
    '2452',
  ),
  room(1, 'wc2248', 'Toalett', 'toilet', [[19.75, 10.45, 25.95, 14.4]], '2248'),
  room(1, 'wc2346', 'Toalett', 'toilet', [[25.95, 10.85, 29.45, 14.4]]),
  room(
    1,
    'modula',
    'Modula',
    'terminal',
    [
      [25.95, 0.95, 40.4, 7.6],
      [37.85, 7.6, 40.4, 12.6],
    ],
    '2443',
  ),
  room(1, 'r2346', 'Kontor', 'office', [[25.95, 7.6, 32.2, 10.85]], '2346'),
  room(1, 'lift1', 'Heis', 'shaft', [[29.45, 10.85, 32.2, 14.4]]),
  room(1, 'lobby1', 'Heishall', 'corridor', [[32.2, 7.6, 34.75, 14.4]]),
  room(1, 'coreStair1', 'Rømningstrapp', 'shaft', [[34.75, 7.6, 37.85, 14.4]]),
  room(
    1,
    'logo',
    'Logo',
    'seminar',
    [
      [40.4, 0.95, 52.25, 10.45],
      [46.7, 10.45, 52.25, 12.6],
    ],
    '2438',
  ),
  room(1, 'r40', 'Grupperom', 'group', [[40.4, 10.45, 43, 14.4]]),
  room(1, 'alfa', 'Alfa', 'group', [[43, 10.45, 46.7, 14.4]], '2240'),
  room(1, 'terminal', 'Terminalstue', 'terminal', [[52.25, 1.95, 64.85, 12.6]]),
  room(1, 'lisp', 'Lisp', 'seminar', [[64.85, 1.95, 76.65, 7.6]], '2428'),
  room(1, 'r2330', 'Kontor', 'office', [[64.85, 7.6, 71.05, 10.85]], '2330'),
  room(1, 'r2234', 'Kopirom', 'print', [[64.85, 10.85, 68.25, 13.35]], '2234'),
  room(1, 'lift2', 'Heis', 'shaft', [[68.25, 10.85, 71.05, 13.35]]),
  room(1, 'lobby2', 'Heishall', 'corridor', [[71.05, 7.6, 73.55, 13.35]]),
  room(1, 'coreStair2', 'Rømningstrapp', 'shaft', [[73.55, 7.6, 76.65, 14.4]]),
  room(1, 'coffee', 'Kaffekrok', 'lounge', [[76.65, 1.95, 79.6, 12.6]]),
  room(1, 'java', 'Java', 'seminar', [[79.6, 1.95, 90.25, 12.6]], '2423'),
  room(1, 'office', 'Administrasjon', 'office', [[103.45, 1.95, 116.5, 7.6]]),
  room(1, 'r2216', 'Møterom', 'office', [[103.45, 7.6, 107.85, 14.4]], '2216'),
  room(1, 'coreStair3', 'Rømningstrapp', 'shaft', [[107.85, 7.6, 110.95, 14.4]]),
  room(1, 'lobby3', 'Heishall', 'corridor', [[110.95, 7.6, 113.45, 14.4]]),
  room(1, 'wc2311', 'Toalett', 'toilet', [[113.45, 7.6, 116.5, 11.8]], '2311'),
  room(1, 'lift3', 'Heis', 'shaft', [[113.45, 11.8, 116.5, 14.4]]),
  room(1, 'mezzanine', 'Mesanin', 'lounge', [
    [116.5, 1.95, 123.3, 16.4],
    [118.8, 16.4, 123.3, 17.8],
    [123.3, 6.4, 125.95, 7.6],
  ]),
  room(1, 'void', '', 'void', [
    [125.95, 1.95, 138.5, 19.5],
    [123.3, 1.95, 125.95, 6.4],
    [123.3, 14.4, 125.95, 17.8],
    [118.8, 17.8, 125.95, 19.5],
    [123.3, 7.6, 124.6, 14.4],
    [90.25, 1.95, 103.45, 12.6],
    [15.7, 17.8, 27.3, 19.5],
    [39, 17.8, 95.7, 19.5],
    [97.2, 17.8, 107, 19.5],
  ]),
  room(1, 'knhBridge', 'Gangbro', 'corridor', [[95.7, 19.5, 97.2, 35.4]]),
  room(1, 'cross', 'Vestfløyen', 'corridor', [[-1.8, -0.1, 1.8, 19.6]]),
  room(1, 'west', 'Vestfløyen', 'corridor', [
    [-21.8, 14.4, -1.8, 16.15],
    [-21.8, 7.6, -18.9, 14.4],
    [-21.8, 5.6, -14.55, 7.6],
  ]),
  room(1, 'python', 'Python', 'terminal', [[-28.8, 0.95, -21.8, 14.4]], '2269'),
  room(1, 'nest', 'Lager', 'nest', [[-21.8, 0.95, -14.55, 5.6]]),
  room(1, 'wcN', 'Toalett', 'toilet', [[-18.9, 7.6, -14.1, 14.4]], '2266'),
  room(1, 'prolog', 'Prolog', 'seminar', [[-14.55, 0.95, -1.8, 7.6]], '2465'),
  room(1, 'r2265', 'Kontor', 'office', [[-14.1, 7.6, -10.2, 14.4]], '2265'),
  room(1, 'liftsN', 'Heis', 'shaft', [[-10.2, 7.6, -7.45, 14.4]]),
  room(1, 'lobbyN', 'Heishall', 'corridor', [[-7.45, 7.6, -5.15, 14.4]]),
  room(1, 'coreStairN', 'Rømningstrapp', 'shaft', [[-5.15, 7.6, -2, 14.4]]),
  room(1, 'eta', 'Eta', 'group', [[-21.8, 16.15, -16.8, 21.1]], '2167'),
  room(1, 'epsilon', 'Epsilon', 'group', [[-16.8, 16.15, -11.2, 21.1]], '2166'),
  room(1, 'delta', 'Delta', 'group', [[-11.2, 16.15, -7.2, 21.1]], '2164'),
  room(1, 'r2161', 'Møterom', 'office', [[-7.2, 16.15, -1.8, 21.1]], '2161'),
  room(1, 'stairA', 'Trapp', 'stairs', [[29.5, 17.8, 36.6, 20.3]]),
  room(1, 'stairB', 'Trapp', 'stairs', [[109.2, 17.8, 116.3, 20.3]]),
  room(1, 'stairN', 'Trapp', 'stairs', [[5.9, 16.4, 15.7, 19.5]]),
  room(1, 'stairC', 'Kantinetrapp', 'stairs', [[124.6, 7.6, 125.95, 14.4]]),
]

const flight = (floor: Floor, id: string, axis: 'x' | 'z', low: number, high: number): Stair => ({
  id,
  floor,
  axis,
  low,
  high,
  rect: rooms.find((entry) => entry.id === id)!.rects[0],
})

export const stairs: Stair[] = [
  flight(0, 'stairA', 'x', 29.5, 36.6),
  flight(0, 'stairB', 'x', 109.2, 116.3),
  flight(0, 'stairN', 'x', 15.7, 5.9),
  flight(0, 'stairC', 'z', 14.4, 7.6),
]

export const SIMULA_POLYGON = [
  { x: 68.9, z: 6 },
  { x: 68.9, z: -5.9 },
  { x: 86.1, z: -11.1 },
  { x: 90.25, z: 0 },
  { x: 90.25, z: 6 },
]

type Extra = { width?: number; opensNight?: number }
const alongX = (floor: Floor, x: number, z: number, kind: DoorPlan['kind'] = 'single', extra: Extra = {}): DoorPlan => ({ floor, x, z, alongX: true, kind, ...extra })
const alongZ = (floor: Floor, x: number, z: number, kind: DoorPlan['kind'] = 'single', extra: Extra = {}): DoorPlan => ({ floor, x, z, alongX: false, kind, ...extra })

export const doorPlans: DoorPlan[] = [
  alongX(0, 3.8, 13.35),
  alongX(0, 20.7, 13.35),
  alongX(0, 22.5, 14.4),
  alongZ(0, 26.55, 6.4),
  ...[27.75, 30.15, 32.55, 34.95, 37.35].map((x) => alongX(0, x, 5.05)),
  alongX(0, 29.4, 7.6),
  alongX(0, 27.25, 13.35),
  alongX(0, 28.7, 13.35),
  alongX(0, 33.9, 13.35),
  alongX(0, 43.05, 13.35, 'double'),
  alongX(0, 59, 13.35, 'double'),
  alongZ(0, 41.8, 10.8),
  alongX(0, 39.8, 14.4),
  alongX(0, 66.6, 13.35),
  alongZ(0, 71.05, 9.2),
  alongX(0, 72.6, 13.35),
  alongX(0, 77.33, 14.4),
  alongX(0, 80, 6),
  alongZ(0, 78, 9.2),
  alongZ(0, 78, 12.5),
  alongX(0, 83.5, 14.4),
  alongZ(0, 90.25, 13),
  alongZ(0, 90.25, 4.6, 'double'),
  alongX(0, 105.4, -2.3, 'double'),
  alongZ(0, 106.6, 1.5),
  alongX(0, 105.7, 14.4),
  alongZ(0, 103.6, 11),
  alongX(0, 112.2, 14.4),
  alongZ(0, 116.5, 15.1, 'open', { width: 1.3 }),
  alongZ(0, 118.75, 17.4, 'open', { width: 2.4 }),
  alongZ(0, 123.2, 10.2, 'double'),
  alongX(0, -6.3, 14.4),
  alongX(0, -6.3, 7.6),

  alongX(1, 5.1, 11.35),
  alongX(1, 6.8, 14.4),
  alongX(1, 10.4, 14.4),
  alongX(1, 16, 12.6),
  alongX(1, 17.7, 12.6),
  alongX(1, 22.5, 14.4),
  alongX(1, 27.5, 14.4),
  alongX(1, 29, 7.6),
  alongX(1, 33.9, 14.4),
  alongX(1, 39.4, 12.6),
  alongX(1, 41.6, 14.4),
  alongX(1, 45.6, 14.4),
  alongX(1, 48.2, 12.6),
  alongX(1, 58, 12.6, 'double'),
  alongX(1, 66.6, 13.35),
  alongZ(1, 71.05, 9.2),
  alongX(1, 72.6, 13.35),
  alongZ(1, 76.65, 5.9),
  alongX(1, 78.1, 12.6, 'open', { width: 2.2 }),
  alongX(1, 89.5, 12.6),
  alongX(0, 98.35, 1.95, 'revolving', { width: 2 }),
  alongX(1, 119.9, 1.95, 'revolving', { width: 2 }),
  alongX(1, 96.45, 19.5, 'open', { width: 1.5 }),
  alongX(1, 105.7, 14.4),
  alongX(1, 112.2, 14.4),
  alongZ(1, 116.5, 5),
  alongZ(1, 116.5, 9.5),
  alongZ(1, 1.8, 15.55, 'double'),
  alongZ(1, -1.8, 15.3, 'single', { opensNight: 2 }),
  alongX(1, -4.5, 16.15),
  alongX(1, -10, 16.15),
  alongX(1, -15.5, 16.15),
  alongX(1, -20.7, 16.15),
  alongX(1, -6.3, 14.4),
  alongX(1, -12, 14.4),
  alongX(1, -16.5, 14.4),
  alongZ(1, -21.8, 8.7),
  alongZ(1, -14.55, 6.8),
  alongX(1, -18, 5.6),
]

export const DOOR_HEIGHT = 2.12

import { type DoorPlan, type Flight, type Room, alongX, alongZ, flight, room } from './shapes.ts'

const FLOOR = 2
const WEST_STAIR = 'stairD'
const EAST_STAIR = 'stairE'

export const thirdFloorRooms: Room[] = [
  ...[FLOOR - 1, FLOOR].flatMap((floor) => [
    room(floor, WEST_STAIR, 'Trapp', 'stairs', [[99.9, 17.8, 107, 19.5]]),
    room(floor, EAST_STAIR, 'Trapp', 'stairs', [[118.8, 17.8, 125.95, 19.5]]),
  ]),
  room(FLOOR, 'stairhall', 'Trapperom', 'corridor', [[95.7, 17.8, 99.9, 19.5]]),
  room(FLOOR, 'eastStairhall', 'Trapperom', 'corridor', [[125.95, 17.8, 130.15, 19.5]]),
  room(FLOOR, 'corridor2', 'Korridor', 'corridor', [
    [77.4, 14.4, 138.5, 17.8],
    [77.4, 17.8, 95.7, 19.5],
    [107, 17.8, 118.8, 19.5],
    [130.15, 17.8, 138.5, 19.5],
    [77.4, 10, 82.6, 14.4],
    [97.8, 10, 104.3, 14.4],
    [121.1, 10, 130.7, 14.4],
    [132.9, 10, 138.5, 14.4],
  ]),
  room(FLOOR, 'building', 'Byggeplass', 'shaft', [
    [76.8, 14.4, 77.4, 19.5],
    [65.6, 6.3, 77.4, 14.4],
    [82.6, 10, 89.8, 14.4],
    [80.3, -1, 89.8, 10],
  ]),
  room(FLOOR, 'bliss', 'Bliss', 'office', [[65.6, -1, 80.3, 6.3], [77.4, 6.3, 80.3, 10]], '3427'),
  room(FLOOR, 'limbo', 'Limbo', 'terminal', [[89.8, -1, 101.9, 10]], '3418'),
  room(FLOOR, 'closet3', 'Bøttekott', 'storage', [[89.8, 10, 93.8, 14.4]]),
  room(FLOOR, 'wc3', 'Toalett', 'toilet', [[93.8, 10, 97.8, 14.4]]),
  room(FLOOR, 'assembler', 'Assembler', 'seminar', [[101.9, -1, 116.5, 7.6], [101.9, 7.6, 104.3, 10]], '3417'),
  room(FLOOR, 'copy3', 'Kopirom', 'print', [[104.3, 7.6, 107.85, 14.4]]),
  room(FLOOR, 'coreStair3', 'Rømningstrapp', 'shaft', [[107.85, 7.6, 110.95, 14.4]]),
  room(FLOOR, 'lobby3', 'Heishall', 'corridor', [[110.95, 7.6, 113.45, 14.4]]),
  room(FLOOR, 'wc3b', 'Toalett', 'toilet', [[113.45, 7.6, 116.5, 11.8]]),
  room(FLOOR, 'lift3', 'Heis', 'shaft', [[113.45, 11.8, 116.5, 14.4]]),
  room(FLOOR, 'algol', 'Algol', 'seminar', [[116.5, -1, 125.9, 10]], '3408'),
  room(FLOOR, 'theta', 'Theta', 'group', [[116.5, 10, 121.1, 14.4]], '3210'),
  room(FLOOR, 'ada', 'Sonen/Ada', 'terminal', [[125.9, -1, 135.6, 10]], '3407'),
  room(FLOOR, 'store3', 'Bod', 'storage', [[130.7, 10, 132.9, 14.4]]),
  room(FLOOR, 'foreningskontoret', 'Foreningskontoret', 'office', [[135.6, -1, 143.7, 9.2], [135.6, 9.2, 138.5, 10]], '3403'),
  room(FLOOR, 'fui', 'FUI', 'office', [[138.5, 9.2, 143.7, 13.2]], '3302'),
  room(FLOOR, 'store3b', 'Materialbod', 'storage', [[138.5, 13.2, 143.7, 19.5]]),
]

export const thirdFloorFlights: Flight[] = [
  flight(FLOOR - 1, WEST_STAIR, 'x', 107, 99.9, true),
  flight(FLOOR - 1, EAST_STAIR, 'x', 118.8, 125.95, true),
]

export const thirdFloorDoors: DoorPlan[] = [
  alongX(FLOOR, 97.4, 17.8, 'double', { opensNight: 3 }),
  alongX(FLOOR, 128.4, 17.8, 'double', { opensNight: 3 }),
  alongZ(FLOOR, 77.4, 17, 'double', { opensNight: Infinity }),
  alongX(FLOOR, 78.85, 10),
  alongX(FLOOR, 100, 10),
  alongX(FLOOR, 92, 14.4),
  alongX(FLOOR, 95.8, 14.4),
  alongX(FLOOR, 103.1, 10),
  alongX(FLOOR, 106, 14.4),
  alongX(FLOOR, 112.2, 14.4, 'open', { width: 1.9 }),
  alongZ(FLOOR, 113.45, 9.5),
  alongX(FLOOR, 119.9, 14.4),
  alongX(FLOOR, 124.8, 10),
  alongX(FLOOR, 127.1, 10),
  alongX(FLOOR, 131.8, 14.4),
  alongX(FLOOR, 136.4, 10, 'single', { needsCard: true }),
  alongX(FLOOR, 139.4, 9.2),
  alongZ(FLOOR, 138.5, 16),
]

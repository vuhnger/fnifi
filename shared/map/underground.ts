import { type DoorPlan, type Flight, type Rect, type Room, alongX, alongZ, flight, room } from './shapes.ts'

export const UNDERGROUND = -2
const MIRROR_AXIS = 111.3
export const mirrored = (x: number) => 2 * MIRROR_AXIS - x

const WEST_FLIGHT: Rect = { x0: -7.45, z0: 7.6, x1: -5.15, z1: 14.4 }
const ARCHIVE_FLIGHT: Rect = { x0: 30, z0: 10.3, x1: 36.8, z1: 12.5 }
const BACKSTAGE_FLIGHT: Rect = { x0: 106.2, z0: -15.5, x1: 113, z1: -13.3 }
const RAMP: Rect = { x0: 126.4, z0: -2.3, x1: 136.3, z1: 1.7 }

const descents: { id: string; name: string; area: Rect; flight: Flight }[] = [
  { id: 'westFlight', name: 'Rømningstrapp', area: WEST_FLIGHT, flight: flight(UNDERGROUND, 'westFlight', 'z', WEST_FLIGHT.z1, WEST_FLIGHT.z0, true) },
  { id: 'archiveFlight', name: 'Arkivtrapp', area: ARCHIVE_FLIGHT, flight: flight(UNDERGROUND, 'archiveFlight', 'x', ARCHIVE_FLIGHT.x0, ARCHIVE_FLIGHT.x1, true) },
  { id: 'backstageFlight', name: 'Scenetrapp', area: BACKSTAGE_FLIGHT, flight: flight(UNDERGROUND, 'backstageFlight', 'x', BACKSTAGE_FLIGHT.x0, BACKSTAGE_FLIGHT.x1, true) },
  { id: 'ramp', name: 'Rampe', area: RAMP, flight: flight(UNDERGROUND, 'ramp', 'x', RAMP.x1, RAMP.x0, true) },
]

const boxOf = ({ x0, z0, x1, z1 }: Rect) => [x0, z0, x1, z1] as [number, number, number, number]

export const undergroundRooms: Room[] = [
  ...descents.flatMap(({ id, name, area }) => [UNDERGROUND, UNDERGROUND + 1].map((floor) => room(floor, id, name, 'stairs', [boxOf(area)]))),
  room(-1, 'westLock', 'Trapperom', 'corridor', [[-7.45, 5.2, -5.15, 7.6]]),
  room(-1, 'archiveBack', 'Trapperom', 'corridor', [[36.8, 10.3, 39, 12.5]]),
  room(-1, 'backstage', 'Bakscene', 'corridor', [[113, -15.5, 116, -13.3]]),
  room(-1, 'rampHead', 'Rampe', 'corridor', [[124.6, -2.3, 126.4, 1.7]]),

  room(UNDERGROUND, 'waste', 'Avfallsrom', 'waste', [[-28.8, 0, -9, 21]]),
  room(UNDERGROUND, 'garageWest', 'P-kjeller', 'garage', [[-9, 0, 39, 21]]),
  room(UNDERGROUND, 'shelterHall', 'Tilfluktsgang', 'bunker', [[39, 9, 66, 12]]),
  room(UNDERGROUND, 'bikeCage', 'Sykkelbur', 'garage', [[39, 0, 52, 9]]),
  room(UNDERGROUND, 'shelter', 'Tilfluktsrom', 'bunker', [[52, 0, 66, 9]]),
  room(UNDERGROUND, 'lockers', 'Boder', 'bunker', [[39, 12, 66, 21]]),
  room(UNDERGROUND, 'garageEast', 'P-kjeller', 'garage', [[66, 0, 104.3, 21]]),
  room(UNDERGROUND, 'mirror', 'epacsE', 'garage', [[104.3, -13.3, 118.3, -2.3], [104.3, -15.5, 106.2, -13.3]]),
  room(UNDERGROUND, 'mirrorHall', 'Kulvert', 'bunker', [[104.3, -2.3, 118.3, 1.7]]),
  room(UNDERGROUND, 'compactor', 'Komprimator', 'waste', [[104.3, 1.7, 138.5, 19.5], [136.3, -2.3, 138.5, 1.7]]),
]

export const undergroundFlights: Flight[] = descents.map((entry) => entry.flight)

export const undergroundDoors: DoorPlan[] = [
  alongZ(-1, -5.15, 6.4, 'single', { opensNight: 2 }),
  alongX(-1, 114.4, -13.3, 'single', { opensNight: 2 }),
  alongZ(-1, 124.6, -0.3, 'double', { opensNight: 2 }),
  alongZ(-1, 39, 11.4, 'single', { opensNight: 3 }),
  alongZ(UNDERGROUND, -9, 10, 'open', { width: 4 }),
  alongZ(UNDERGROUND, 39, 10.5, 'double'),
  alongX(UNDERGROUND, 45, 9),
  alongX(UNDERGROUND, 59, 9),
  alongX(UNDERGROUND, 47, 12),
  alongX(UNDERGROUND, 62, 12),
  alongZ(UNDERGROUND, 66, 10.5, 'double'),
  alongZ(UNDERGROUND, 104.3, 10, 'open', { width: 4 }),
  alongX(UNDERGROUND, 112.6, -2.3, 'double'),
  alongX(UNDERGROUND, 111, 1.7, 'double'),
]

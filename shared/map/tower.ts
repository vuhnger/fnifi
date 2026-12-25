import { type Box, type DoorPlan, type Floor, type Flight, type Room, type RoomKind, alongX, alongZ, flight, room } from './shapes.ts'

type TowerFloor = { name: string; kind: RoomKind; layout: 'ring' | 'open' | 'cells'; opensNight: number }

const towerFloors: TowerFloor[] = [
  { name: 'Vestibylen', kind: 'lounge', layout: 'open', opensNight: 2 },
  { name: 'Professorkantina', kind: 'dining', layout: 'ring', opensNight: 2 },
  { name: 'Terminalstua', kind: 'terminal', layout: 'ring', opensNight: 2 },
  { name: 'Maskinhallen', kind: 'server', layout: 'open', opensNight: 2 },
  { name: 'Eksamenssalen', kind: 'exam', layout: 'ring', opensNight: 4 },
  { name: 'Robotikklaben', kind: 'lab', layout: 'open', opensNight: 4 },
  { name: '716', kind: 'office', layout: 'cells', opensNight: 4 },
  { name: 'Båndarkivet', kind: 'archive', layout: 'ring', opensNight: 5 },
  { name: 'Ventilasjonsloftet', kind: 'technical', layout: 'ring', opensNight: 5 },
  { name: 'Masterkontoret', kind: 'master', layout: 'open', opensNight: 5 },
]

const HALL: Box = [-24, -23, -17.5, -8]
const RING: Box[] = [[-12.3, -23, -8, -18], [-12.3, -18, -8, -13], [-12.3, -13, -8, -8], [-17.5, -23, -12.3, -20.1], [-17.5, -10.9, -12.3, -8]]
const AISLE: Box = [-19.3, -23, -17.5, -8]
const CELL_DEPTH = 5
const FLIGHTS: Box[] = [[-17.5, -18.5, -16, -12.5], [-16, -18.5, -14.5, -12.5]]
const SOUTH_LANDING: Box = [-17.5, -12.5, -14.5, -10.9]
const NORTH_LANDING: Box = [-17.5, -20.1, -14.5, -18.5]
const LIFT: Box = [-14.5, -16.7, -12.3, -14.3]
const DUCTS: Box[] = [[-14.5, -20.1, -12.3, -16.7], [-14.5, -14.3, -12.3, -10.9]]

const flightId = (index: number) => `towerStair${index}`
const hasFlight = (index: number) => index >= 0 && index < towerFloors.length - 1

function planCore(floor: Floor): Room[] {
  const landings = floor % 2 ? [NORTH_LANDING, SOUTH_LANDING] : [SOUTH_LANDING, NORTH_LANDING]
  const flights = [floor, floor - 1].map((index) =>
    hasFlight(index) ? room(floor, flightId(index), 'Trapp', 'stairs', [FLIGHTS[index % 2]]) : room(floor, 'towerShaft', 'Sjakt', 'shaft', [FLIGHTS[1]]),
  )
  return [
    ...flights,
    room(floor, 'towerLanding', 'Trapperom', 'corridor', [landings[0]]),
    room(floor, 'towerCloset', `Bøttekott ${floor + 1}`, 'storage', [landings[1]]),
    room(floor, 'towerLift', `Heis ${floor + 1}`, 'lift', [LIFT]),
    ...DUCTS.map((box, index) => room(floor, `towerDuct${index}`, 'Sjakt', 'shaft', [box])),
  ]
}

function planRooms({ name, kind, layout }: TowerFloor, floor: Floor): Room[] {
  const hall = `towerHall${floor}`
  if (layout === 'open') return [room(floor, hall, name, kind, [HALL, ...RING])]
  const corridor = room(floor, 'towerCorridor', 'Korridor', 'corridor', layout === 'cells' ? [...RING, AISLE] : RING)
  if (layout === 'ring') return [corridor, room(floor, hall, name, kind, [HALL])]
  const [x0, z0] = HALL
  return [corridor, ...[0, 1, 2].map((index) => room(floor, `${hall}cell${index}`, `${name}${index}`, kind, [[x0, z0 + index * CELL_DEPTH, AISLE[0], z0 + (index + 1) * CELL_DEPTH]]))]
}

function planDoors({ layout, opensNight }: TowerFloor, floor: Floor): DoorPlan[] {
  const [landingZ, closetZ] = floor % 2 ? [NORTH_LANDING[1], SOUTH_LANDING[3]] : [SOUTH_LANDING[3], NORTH_LANDING[1]]
  const shared = [alongX(floor, -16, landingZ, 'single', { opensNight }), alongX(floor, -16, closetZ), alongZ(floor, LIFT[2], -15.5, 'lift', { width: 1.2, opensNight })]
  if (layout === 'ring') return [...shared, alongZ(floor, HALL[2], -21.5), alongZ(floor, HALL[2], -9.5)]
  if (layout === 'cells') return [...shared, ...[0, 1, 2].map((index) => alongZ(floor, AISLE[0], HALL[1] + (index + 0.5) * CELL_DEPTH))]
  return shared
}

export const isInTower = ({ id }: Room) => id.startsWith('tower')
const newestOn = (night: number) => Math.max(...towerFloors.map(({ opensNight }) => opensNight).filter((opened) => opened <= night))
export const isHighInTower = (room: Room, night: number) => isInTower(room) && room.floor > 0 && towerFloors[room.floor].opensNight === newestOn(night)

export const towerRooms: Room[] = [
  room(0, 'towerPassage', 'Passasjen', 'outdoor', [[-16.5, 14.4, -8.8, 16.4], [-16.5, 0.95, -14, 14.4], [-16.5, -8, -14, 0.95]]),
  room(1, 'towerBridge', 'Gangbrua', 'outdoor', [[-1.8, -12, 1.8, -0.1], [-8, -12, -1.8, -9]]),
  ...towerFloors.flatMap((entry, floor) => [...planCore(floor), ...planRooms(entry, floor)]),
]

export const towerFlights: Flight[] = towerFloors.slice(1).map((_, index) => {
  const [, north, , south] = FLIGHTS[0]
  return index % 2 ? flight(index, flightId(index), 'z', north, south, true) : flight(index, flightId(index), 'z', south, north, true)
})

export const towerDoors: DoorPlan[] = [
  alongZ(0, -8.8, 15.4, 'double', { opensNight: 2 }),
  alongX(0, -15.25, -8, 'double', { opensNight: 2 }),
  alongX(1, 0, -0.1, 'double', { opensNight: 2 }),
  alongZ(1, -8, -10.5, 'double', { opensNight: 2 }),
  ...towerFloors.flatMap(planDoors),
]

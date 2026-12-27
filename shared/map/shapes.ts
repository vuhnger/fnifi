export type Floor = number
export const nameFloor = (floor: Floor) => (floor < 0 ? `U${-floor}` : String(floor + 1))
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
  | 'pub'
  | 'technical'
  | 'storage'
  | 'archive'
  | 'outdoor'
  | 'lift'
  | 'dining'
  | 'server'
  | 'exam'
  | 'lab'
  | 'master'
  | 'garage'
  | 'waste'
  | 'bunker'
export type Room = { id: string; name: string; floor: Floor; kind: RoomKind; rects: Rect[]; number?: string }
export type Flight = { id: string; floor: Floor; axis: 'x' | 'z'; low: number; high: number; isEnclosed: boolean; isSpiral: boolean }
export type Stair = Flight & { rect: Rect }
export type DoorPlan = { floor: Floor; x: number; z: number; alongX: boolean; kind: 'single' | 'double' | 'lift' | 'open' | 'revolving'; width?: number; opensNight?: number; needsCard?: true }

export type Box = [x0: number, z0: number, x1: number, z1: number]

export const DOOR_HEIGHT = 2.12

export const room = (floor: Floor, id: string, name: string, kind: RoomKind, boxes: Box[], number?: string): Room => ({
  id,
  name,
  floor,
  kind,
  rects: boxes.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1 })),
  number,
})

export const flight = (floor: Floor, id: string, axis: 'x' | 'z', low: number, high: number, isEnclosed = false, isSpiral = false): Flight => ({ id, floor, axis, low, high, isEnclosed, isSpiral })

type Extra = Pick<DoorPlan, 'width' | 'opensNight' | 'needsCard'>
export const alongX = (floor: Floor, x: number, z: number, kind: DoorPlan['kind'] = 'single', extra: Extra = {}): DoorPlan => ({ floor, x, z, alongX: true, kind, ...extra })
export const alongZ = (floor: Floor, x: number, z: number, kind: DoorPlan['kind'] = 'single', extra: Extra = {}): DoorPlan => ({ floor, x, z, alongX: false, kind, ...extra })

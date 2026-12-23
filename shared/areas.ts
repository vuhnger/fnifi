import { type Floor, type Room, roomAt } from './building.ts'

export type Area = 'canteen' | 'computers' | 'seminars' | 'bridge' | 'library' | 'thirdFloor' | 'basement'

const areasByKind: Partial<Record<Room['kind'], Area>> = { canteen: 'canteen', kitchen: 'canteen', terminal: 'computers', library: 'library' }

const areasByRoom: Record<string, Area> = {
  corridor0: 'seminars', shell: 'seminars', sed: 'seminars', normarc: 'seminars', scheme: 'seminars',
  corridor1: 'bridge', void: 'bridge', cross: 'bridge', knhBridge: 'bridge',
  corridor2: 'thirdFloor', stairhall: 'thirdFloor', lobby3: 'thirdFloor',
  culvert: 'basement', landing: 'basement', beerStore: 'basement', goods: 'basement', ventilation: 'basement', plant: 'basement', basementStore: 'basement', lockups: 'basement',
}

export const areaOf = ({ id, kind }: Room): Area | null => areasByRoom[id] ?? areasByKind[kind] ?? null

export function areaAt(floor: Floor, x: number, z: number) {
  const room = roomAt(floor, x, z)
  return room ? areaOf(room) : null
}

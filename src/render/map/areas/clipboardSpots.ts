import type { AreaName } from '../../../../shared/map/areas.ts'
import type { Floor } from '../../../../shared/map/building.ts'
import { strings } from '../../../locales/strings.ts'

type Spot = { area: AreaName; floor: Floor; x: number; z: number; nx: number; nz: number }

export const CLIPBOARD = { width: 0.34, height: 0.48, y: 1.56 }

export const clipboardSpots: Spot[] = [
  { area: 'canteen', floor: 0, x: 123.2, z: 6.48, nx: 1, nz: 0 },
  { area: 'kitchen', floor: 0, x: 112.4, z: 7.6, nx: 0, nz: -1 },
  { area: 'computers', floor: 1, x: 52.25, z: 6.21, nx: 1, nz: 0 },
  { area: 'seminars', floor: 0, x: 79.6, z: 14.4, nx: 0, nz: 1 },
  { area: 'bridge', floor: 1, x: 104.3, z: 17.8, nx: 0, nz: -1 },
  { area: 'library', floor: 0, x: 56.59, z: 13.35, nx: 0, nz: -1 },
  { area: 'thirdFloor', floor: 2, x: 110.48, z: 14.4, nx: 0, nz: 1 },
  { area: 'basement', floor: -1, x: 96.64, z: 1.7, nx: 0, nz: 1 },
]

const NIGHTS = strings.clipboards.canteen.nights.length

export function sheetFor(index: number, night: number) {
  const { area } = clipboardSpots[(index + Math.floor((night - 1) / NIGHTS)) % clipboardSpots.length]
  const { title, hand, nights } = strings.clipboards[area]
  return { title, hand, lines: nights[(night - 1) % NIGHTS] }
}

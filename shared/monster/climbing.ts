import { roomAt, stairAt } from '../map/building.ts'
import { doorAt } from '../map/grid.ts'
import type { Body } from '../map/world.ts'

const UNCLINGABLE = ['void', 'stairs', 'canteen', 'shaft']

export const CRAWL_NIGHT = 4

export function clingable(body: Body) {
  if (stairAt(body.floor, body.x, body.z)) return false
  const room = roomAt(body.floor, body.x, body.z)
  return room ? !UNCLINGABLE.includes(room.kind) : doorAt(body) >= 0
}

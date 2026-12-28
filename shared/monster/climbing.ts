import { isOutOfReach, roomAt, stairAt } from '../map/building.ts'
import { doorAt } from '../map/grid.ts'
import type { Body } from '../map/world.ts'

const UNCLINGABLE = ['void', 'stairs', 'canteen', 'shaft']


export function clingable(body: Body) {
  if (isOutOfReach(body) || stairAt(body.floor, body.x, body.z)) return false
  const room = roomAt(body.floor, body.x, body.z)
  return room ? !UNCLINGABLE.includes(room.kind) : doorAt(body) >= 0
}

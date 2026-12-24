import { type Stair, floorAt } from '../../shared/map/building.ts'
import type { Body } from '../../shared/map/world.ts'

export function onStair(stair: Stair, share: number): Body {
  const { axis, floor, high, low, rect } = stair
  const along = low + (high - low) * share
  const at = axis === 'x' ? { x: along, z: (rect.z0 + rect.z1) / 2 } : { x: (rect.x0 + rect.x1) / 2, z: along }
  return { floor: floorAt(floor, at.x, at.z), ...at }
}

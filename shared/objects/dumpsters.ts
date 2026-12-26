import { distance } from '../common/math.ts'
import { type Rng, shuffled } from '../common/rng.ts'
import { descents, doors } from '../map/building.ts'
import { props } from '../map/furniture/furniture.ts'
import { distanceToWalkable } from '../map/grid.ts'
import { UNDERGROUND } from '../map/underground.ts'
import type { Body } from '../map/world.ts'

const LID = 1.2
const REMOTE = 20

export const dumpsters = props.filter((prop) => prop.model === 'dumpster' && prop.floor === UNDERGROUND && distanceToWalkable(prop) < 1.5).map(({ floor, x, z }) => ({ floor, x, y: LID, z }))

export const remoteDumpsters = dumpsters.filter((spot) => descents.every((id) => distance(doors[id], spot) >= REMOTE))

export function chooseDumpster(rng: Rng, taken: readonly Body[], apart: number) {
  const spots = shuffled(rng, remoteDumpsters)
  return spots.find((spot) => taken.every((other) => distance(other, spot) > apart)) ?? spots[0]
}

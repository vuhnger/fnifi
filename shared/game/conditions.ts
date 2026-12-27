import { createRng, pick } from '../common/rng.ts'
import { isUnderground } from '../map/building.ts'
import type { Body } from '../map/world.ts'
import { nightOn } from './nights.ts'

export type Condition = 'fog' | 'flood'

const CHANCE = 0.5
export const FLOODED_FLOOR = -1

export function conditionOn(seed: number, night: number): Condition | null {
  const { conditions } = nightOn(night)
  if (conditions.length === 0) return null
  const rng = createRng((seed ^ (night * 0x4b1d3a7f)) >>> 0)
  return rng() < CHANCE ? pick(rng, conditions) : null
}

export const isFlooded = (condition: Condition | null, body: Body) => condition === 'flood' && body.floor === FLOODED_FLOOR && !isUnderground(body)

import { roomAt } from '../map/building.ts'
import type { Spot } from '../map/furniture/furniture.ts'
import { createRng, shuffled } from '../common/rng.ts'
import { nightOn } from './nights.ts'
import { SPARE_BOTTLES, isTowerSpot } from './rules.ts'

const STASH_NIGHTS = [2, 3, 4, 5]
const STASH_SHARE = 0.5
const PAIR_GAP = 0.25

const stashAreas = {
  library: ({ floor, x, z }: Spot) => roomAt(floor, x, z)?.kind === 'library',
  tower: isTowerSpot,
}
export type StashArea = keyof typeof stashAreas

export function stashOn(seed: number, night: number, players: number): StashArea | null {
  if (players < 2) return null
  const [library, tower] = shuffled(createRng((seed ^ 0x7a3d70a1) >>> 0), STASH_NIGHTS)
  return night === library ? 'library' : night === tower ? 'tower' : nightOn(night).stash
}

export function chooseBottleSpots(area: StashArea | null, spots: readonly Spot[], quota: number): Spot[] {
  if (!area) return spots.slice(0, Math.ceil(quota * 1.7))
  const inside = spots.filter(stashAreas[area])
  const stashed = [...inside, ...inside.map((spot) => ({ ...spot, x: spot.x - PAIR_GAP }))].slice(0, Math.ceil(quota * STASH_SHARE) + SPARE_BOTTLES)
  const elsewhere = spots.filter((spot) => !stashAreas[area](spot))
  return [...stashed, ...elsewhere.slice(0, quota + SPARE_BOTTLES - stashed.length)]
}

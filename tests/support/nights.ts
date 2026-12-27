import { type Danger, LAST_NIGHT, hasDanger, isBottleNight, nightOn } from '../../shared/game/nights.ts'
import type { Foe } from '../../shared/game/state.ts'

export const nights = Array.from({ length: LAST_NIGHT }, (_, index) => index + 1)
export const bottleNights = nights.filter(isBottleNight)
export const nightRules = nights.map((night) => nightOn(night).rules)
export const firstWith = (danger: Danger) => nights.find((night) => hasDanger(night, danger))!

const firstOf = (kind: Foe) => nights.find((night) => nightOn(night).kind === kind)!
export const FIGHT_NIGHT = firstOf('pantemannen')
export const SURGEON_NIGHT = firstOf('surgeon')
export const SHARED_NIGHT = firstOf('both')

export const teamsOn = (sizes: readonly number[]) => bottleNights.flatMap((night) => (night < SHARED_NIGHT ? sizes : [sizes[night % sizes.length]]).map((size) => ({ night, size })))

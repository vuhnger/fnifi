import { type Danger, LAST_NIGHT, hasDanger, isBottleNight, nightOn } from '../../shared/game/nights.ts'
import type { Foe } from '../../shared/game/state.ts'

export const nights = Array.from({ length: LAST_NIGHT }, (_, index) => index + 1)
export const bottleNights = nights.filter(isBottleNight)
export const nightRules = nights.map((night) => nightOn(night).rules)
export const findFirstNight = (danger: Danger) => nights.find((night) => hasDanger(night, danger))!

export const findNights = (kind: Foe) => nights.filter((night) => nightOn(night).kind === kind)
const findNight = (kind: Foe) => findNights(kind)[0]
export const FIGHT_NIGHT = findNight('pantemannen')
export const SURGEON_NIGHT = findNight('surgeon')
export const SHARED_NIGHT = findNight('both')
export const CLASS_NIGHT = findNight('visit')
export const PUB_NIGHT = nights.find((night) => nightOn(night).errands.flat().includes('beers'))!
export const POND_NIGHT = findNight('pond')
export const LECTURER_NIGHT = findNight('lecturer')

type Sizes = readonly number[]
export const earlyNights = bottleNights.filter((night) => night < SHARED_NIGHT)
export const lateNights = bottleNights.filter((night) => night > SHARED_NIGHT)
export const earlyTeams = (sizes: Sizes) => earlyNights.flatMap((night) => sizes.map((size) => ({ night, size })))
export const lateTeams = (sizes: Sizes) => lateNights.map((night) => ({ night, size: sizes[night % sizes.length] }))
export const teamsOn = (sizes: Sizes) => [...earlyTeams(sizes), ...lateTeams(sizes)]

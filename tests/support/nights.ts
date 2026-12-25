import { LAST_NIGHT, isBottleNight } from '../../shared/game/rules.ts'

export const nights = Array.from({ length: LAST_NIGHT }, (_, index) => index + 1)
export const bottleNights = nights.filter(isBottleNight)

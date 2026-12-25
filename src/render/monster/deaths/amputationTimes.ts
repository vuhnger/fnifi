export const SHOW = { from: 5.4, to: 6.2 }
const STROKES = 11
const FIRST_STROKE = 7
const SLOWEST_STROKE = 0.62
const STROKE_LOSS = 0.02
export const SAWING = Array.from({ length: STROKES }, (_, index) => FIRST_STROKE + index * SLOWEST_STROKE - (STROKE_LOSS * index * (index - 1)) / 2)
export const SEVERED_AT = 12.8
export const LIFT = { from: 13.1, to: 14 }
export const TOSS = { from: 14.8, to: 15.3 }
export const FIT = { from: 15.8, to: 17 }
export const SCREWS = [17.3, 17.8, 18.3, 18.8]
export const PARTING = { from: 19.1, to: 19.8 }
export const KICK = { from: 19.6, to: 20.15 }
export const AMPUTATED_AT = 20.5

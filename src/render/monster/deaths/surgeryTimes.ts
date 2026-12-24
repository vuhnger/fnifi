type Span = { from: number; to: number }

export const FALL_SECONDS = 0.8
const STABS = 21
const FIRST_STAB = 3.1
const SLOWEST_GAP = 0.46
const GAP_LOSS = 0.01
export const STRIKES = Array.from({ length: STABS }, (_, index) => FIRST_STAB + index * SLOWEST_GAP - (GAP_LOSS * index * (index - 1)) / 2)
export const WASH: Span = { from: 11.5, to: 14 }
export const STROKES = [
  { from: 12.2, to: 12.7, y: 0.05, way: 1 },
  { from: 12.8, to: 13.3, y: -0.002, way: -1 },
  { from: 13.4, to: 13.95, y: -0.054, way: 1 },
] as const
export const LOWER: Span = { from: 15, to: 15.9 }
export const CUT = { from: 16.2, to: 17.5, top: 1.33, bottom: 1.06, middle: 1.17 }
export const PULL: Span = { from: 17.7, to: 20 }
export const DARK_AT = 20.6

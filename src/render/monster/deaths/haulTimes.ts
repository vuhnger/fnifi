export const FALLEN_AT = 0.55
export const HAUL = { from: 0.7, to: 2.9 }
export const WAKE_AT = 3.4
const STEPS = 3
export const TUGS = Array.from({ length: STEPS }, (_, step) => HAUL.from + ((HAUL.to - HAUL.from) * step) / STEPS)

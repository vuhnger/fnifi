import { clamp } from '../common/math.ts'
import { NIGHT_SECONDS } from '../game/rules.ts'

const WRONGNESS = [0, 0.3, 0.56, 0.85, 1.15, 1.27, 1.4, 1.55]
export const WORST_NIGHT = WRONGNESS.length
export const NIGHT_PARTS = 4

export const decayNight = (night: number) => Math.min(night, WORST_NIGHT)

export function getWrongness(night: number) {
  const place = clamp(night, 1, WORST_NIGHT) - 1
  const from = Math.floor(place)
  const next = WRONGNESS[Math.min(from + 1, WRONGNESS.length - 1)]!
  return WRONGNESS[from]! + (next - WRONGNESS[from]!) * (place - from)
}

export function getProgress(night: number, elapsed: number) {
  if (night === 1) return night
  return night + Math.min(NIGHT_PARTS - 1, Math.floor((elapsed / NIGHT_SECONDS) * NIGHT_PARTS)) / NIGHT_PARTS
}

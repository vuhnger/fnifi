import { TODDLER } from '../../../shared/game/rules.ts'
import type { MusicBoxView } from '../../../shared/game/state.ts'

const WARM = 0xff9a4a
const TIRED_SECONDS = 6
const MOST_BOXES = Math.max(...TODDLER.boxes)
const LEVEL = { idle: 0.3, tired: 0.6, playing: 1 }

export const bedGlow = { ...TODDLER.bed, y: 1.6, color: WARM, strength: 12 }
export const boxGlows = Array.from({ length: MOST_BOXES }, () => ({ ...TODDLER.seat, y: 1, color: WARM, strength: 24 }))

export function boxLevel({ left }: MusicBoxView, time: number) {
  if (left === 0) return LEVEL.idle
  return left < TIRED_SECONDS ? LEVEL.tired + Math.sin(time * 9) * 0.2 : LEVEL.playing
}

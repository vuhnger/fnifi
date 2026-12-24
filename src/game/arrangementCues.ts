import type { Arrangement, ArrangementKind } from '../../shared/arrangements.ts'
import type { OneShotName, SoundOptions } from '../audio/engine.ts'
import { spotAbove } from '../audio/places.ts'

const cues: Record<ArrangementKind, [name: OneShotName, gain: number, rate: number]> = {
  chess: ['knock', 0.3, 1.9],
  cake: ['clink', 0.35, 0.9],
  figures: ['wireTwang', 0.12, 2],
  teeth: ['skitter', 0.2, 1.5],
  paperHands: ['crinkle', 0.4, 1.2],
  doll: ['jointCrack', 0.3, 1.5],
  pencils: ['knock', 0.35, 2.2],
  lunch: ['wetClicks', 0.2, 1],
  meal: ['clink', 0.4, 0.8],
  boots: ['footstep', 0.5, 0.8],
  glasses: ['skitter', 0.18, 1.9],
  cards: ['crinkle', 0.3, 1.7],
  mugs: ['clink', 0.45, 0.65],
  nest: ['wetClicks', 0.2, 1.6],
}

export function cueArrangement({ kind, floor, x, y, z }: Arrangement): [name: OneShotName, options: SoundOptions] {
  const [name, gain, rate] = cues[kind]
  return [name, { ...spotAbove({ floor, x, z }, y), gain, rate }]
}

import type { Arrangement, ArrangementKind } from '../../../shared/map/furniture/arrangements.ts'
import type { FloorKind } from '../../../shared/map/furniture/floorArrangements.ts'
import type { OneShotName, SoundOptions } from '../../audio/engine/engine.ts'
import { spotAbove } from '../../audio/engine/places.ts'

const cues: Record<ArrangementKind | FloorKind, [name: OneShotName, gain: number, rate: number]> = {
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
  candles: ['gasHiss', 0.12, 2.4],
  books: ['bookDrop', 0.3, 1.5],
  shoes: ['footstep', 0.5, 0.9],
  shirts: ['wireTwang', 0.2, 0.7],
  balloons: ['hardStep', 1, 2.3],
  fir: ['breaker', 0.45, 1.4],
  clocks: ['ratchet', 0.3, 1.5],
  papers: ['crinkle', 0.6, 0.8],
  bedding: ['wetClicks', 0.3, 0.8],
}

export function cueArrangement({ kind, floor, x, y, z }: Arrangement<ArrangementKind | FloorKind>): [name: OneShotName, options: SoundOptions] {
  const [name, gain, rate] = cues[kind]
  return [name, { ...spotAbove({ floor, x, z }, y), gain, rate }]
}

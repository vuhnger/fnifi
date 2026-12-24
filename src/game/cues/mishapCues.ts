import type { Mishap } from '../../../shared/oddities/mishaps.ts'
import type { OneShotName } from '../../audio/engine/engine.ts'
import { ARM } from '../../render/oddities/mishaps/ceilingArm.ts'
import { TILE_LANDS } from '../../render/oddities/mishaps/objects.ts'
import { PRINTS } from '../../render/oddities/mishaps/prints.ts'

type Shot = [name: OneShotName, gain: number, height: number, rate?: number, wait?: number]

const repeat = ({ count, seconds }: (typeof PRINTS)[keyof typeof PRINTS], shot: (index: number) => Shot[]) =>
  Array.from({ length: count }, (_, i) => shot(i).map(([name, gain, height, rate = 1, wait = 0]): Shot => [name, gain, height, rate, wait + i * seconds])).flat()

export const mishapCues: Record<Mishap, Shot[]> = {
  fallingTile: [['jointCrack', 0.5, 3, 0.8], ['bookDrop', 1, 0, 0.8, TILE_LANDS], ['clatter', 0.5, 0, 1.3, TILE_LANDS + 0.02]],
  burstPipe: [['pipeKnock', 0.9, 3, 0.8], ['gasHiss', 0.9, 3, 0.9, 0.12], ['tapRun', 0.5, 2, 1.2, 0.3]],
  rollingPaper: [['roll', 0.35, 0, 0.8], ['crinkle', 0.3, 0, 0.7, 0.2], ['crinkle', 0.25, 0, 0.6, 1.5]],
  struckWindow: [['knock', 1, 1.6, 0.62], ['bookDrop', 0.45, 1.6, 1.3], ['squawk', 0.12, 1.6, 1.7, 0.12]],
  wetFeet: repeat(PRINTS.feet, (i) => [['footstep', 0.75, 0, 0.8 + (i % 2) * 0.06], ['wetClicks', 0.16, 0, 1.3, 0.04]]),
  roaches: [['skitter', 0.5, 0, 1.6], ['skitter', 0.45, 0, 1.9, 0.5], ['skitter', 0.35, 0, 1.7, 1.2], ['scuttle', 0.3, 0, 2, 0.2]],
  ceilingArm: [['haul', 0.3, 3, 1.4], ['jointCrack', 0.6, 2.6, 0.7, ARM.opens], ['wetClicks', 0.3, 1.8, 0.8, ARM.reaches], ['knuckles', 0.45, 1.8, 0.9, ARM.reaches + 1.6], ['jointCrack', 0.7, 2.4, 1.1, ARM.leaves], ['knock', 0.6, 3, 0.7, ARM.gone]],
  risingBlood: [['wetClicks', 0.35, 0, 0.7], ['wetClicks', 0.3, 1.5, 0.9, 2.4], ['inhaledSpeech', 0.12, 2, 0.6, 3.5], ['wetClicks', 0.3, 3, 1.1, 5.5]],
  wetHands: repeat(PRINTS.hands, (i) => [['knock', 0.45, 1.4, 1.5 + (i % 3) * 0.08], ['wetClicks', 0.2, 1.4, 1.2, 0.03]]),
}

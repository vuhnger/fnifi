import type { Mishap } from '../../shared/mishaps.ts'
import type { OneShotName } from '../audio/engine.ts'
import { TILE_LANDS } from '../render/mishaps/objects.ts'
import { PRINTS } from '../render/mishaps/prints.ts'

type Shot = [name: OneShotName, gain: number, height: number, rate?: number, wait?: number]

const repeat = ({ count, seconds }: (typeof PRINTS)[keyof typeof PRINTS], shot: (index: number) => Shot[]) =>
  Array.from({ length: count }, (_, i) => shot(i).map(([name, gain, height, rate = 1, wait = 0]): Shot => [name, gain, height, rate, wait + i * seconds])).flat()

export const mishapCues: Record<Mishap, Shot[]> = {
  fallingTile: [['jointCrack', 0.5, 3, 0.8], ['bookDrop', 1, 0, 0.8, TILE_LANDS], ['clatter', 0.5, 0, 1.3, TILE_LANDS + 0.02]],
  burstPipe: [['pipeKnock', 0.9, 3, 0.8], ['gasHiss', 0.9, 3, 0.9, 0.12], ['tapRun', 0.5, 2, 1.2, 0.3]],
  rollingPaper: [['roll', 0.35, 0, 0.8], ['crinkle', 0.3, 0, 0.7, 0.2], ['crinkle', 0.25, 0, 0.6, 1.5]],
  struckWindow: [['knock', 1, 1.6, 0.62], ['bookDrop', 0.45, 1.6, 1.3], ['squawk', 0.12, 1.6, 1.7, 0.12]],
  wetFeet: repeat(PRINTS.feet, (i) => [['footstep', 0.75, 0, 0.8 + (i % 2) * 0.06], ['wetClicks', 0.16, 0, 1.3, 0.04]]),
  wetHands: repeat(PRINTS.hands, (i) => [['knock', 0.45, 1.4, 1.5 + (i % 3) * 0.08], ['wetClicks', 0.2, 1.4, 1.2, 0.03]]),
}

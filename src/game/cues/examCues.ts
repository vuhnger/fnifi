import type { EventOf } from '../../../shared/game/state.ts'
import { blackboard, protocolSite } from '../../../shared/objectives/grades.ts'
import { spotAbove as at } from '../../audio/engine/places.ts'
import type { Cue } from './cues.ts'

const board = at(blackboard, 1.6)
const desk = at(protocolSite, 0.8)
const strokes = (rate: number): Cue[] => [0, 0.16, 0.38].map((delay) => ['chalk', { ...board, gain: 1.1, rate }, delay])

export const examCues: Record<EventOf<'grades'>['act'], Cue[]> = {
  stamped: [['stab', { gain: 0.5, rate: 0.55 }], ['bookDrop', { gain: 0.6, rate: 0.7 }, 0.05]],
  restamp: [...strokes(0.75), ['stab', { gain: 0.45, rate: 0.6 }, 0.55], ['stab', { gain: 0.45, rate: 0.68 }, 0.8]],
  strike: [['chalkScreech', { ...board, gain: 0.7, rate: 1.3 }]],
  called: [['chalkScreech', { ...board, gain: 1 }], ['stingerCluster', { gain: 0.6 }], ['inhaledSpeech', { ...board, gain: 1, rate: 0.6 }, 0.5]],
  signed: [['receipt', { ...desk, gain: 0.6 }], ['agony', { ...board, gain: 1, rate: 0.8 }]],
  refused: [['doorLocked', { ...desk, gain: 0.8 }], ['stingerDrop', { gain: 0.6 }]],
}

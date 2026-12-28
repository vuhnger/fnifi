import type { GameEvent } from '../../../shared/game/state.ts'
import type { Sound } from '../../audio/engine/places.ts'

type Act = Extract<GameEvent, { type: 'descent' }>['act']
type Cue = readonly [...sound: Sound, wait?: number]

export const ownDescentCues: Partial<Record<Act, readonly Cue[]>> = {
  entered: [['powerDown', 0.9, 0.55], ['bookDrop', 0.7, 0.6, 0.9]],
  caught: [['chokedScream', 1.1, 0.75], ['stingerCluster', 1, 1], ['powerDown', 0.8, 0.7, 0.3]],
  returned: [['powerUp', 0.6, 0.7]],
}

export const sharedDescentCues: Partial<Record<Act, readonly Cue[]>> = {
  card: [['ratchet', 0.7, 1.3], ['depositMotor', 0.3, 1.6, 0.2]],
  blank: [['ratchet', 0.6, 0.7], ['crinkle', 0.6, 0.8, 0.25]],
  fed: [['rattle', 0.6, 1.2], ['haul', 0.8, 0.7, 0.5], ['liftDing', 0.4, 0.5, 0.6]],
  descended: [['powerDown', 0.9, 0.5], ['stingerDrop', 0.7, 0.8, 0.4]],
  caught: [['chokedScream', 0.6, 0.75]],
  doors: [['doorSlam', 0.7, 0.6], ['rattle', 0.5, 0.8, 0.05]],
  lamp: [['breaker', 0.5, 1.2]],
}

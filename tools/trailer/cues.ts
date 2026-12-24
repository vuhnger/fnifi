import type { LoopName, OneShotName } from '../../src/audio/synth.ts'
import { framesOf, FRAMES_PER_SECOND, type ShotName, shots, startOf } from './shots.ts'

type Mood = { pan?: number; speed?: number; variant?: number }
export type Cue = Mood & { sound: OneShotName | LoopName; start: number; gain: number; seconds?: number; isReversed?: boolean }

export const TRAILER_SECONDS = shots.reduce((sum, shot) => sum + framesOf(shot), 0) / FRAMES_PER_SECOND
export const CUTS = [startOf('silence'), startOf('gape') + 1.1]

const hit = (shot: ShotName, offset: number, sound: OneShotName, gain: number, mood: Mood = {}): Cue => ({ sound, start: startOf(shot) + offset, gain, ...mood })
const bed = (from: ShotName, to: ShotName, sound: LoopName, gain: number, mood: Mood = {}): Cue => ({ sound, start: startOf(from), seconds: startOf(to) - startOf(from), gain, ...mood })
const beat = (shot: ShotName, offsets: number[], sound: OneShotName, gain: number, mood: Mood = {}) =>
  offsets.map((offset, index) => hit(shot, offset, sound, gain, { variant: index % 2, pan: index % 2 ? 0.15 : -0.15, ...mood }))

export const cues: Cue[] = [
  bed('corridor', 'ceiling', 'hvac', 0.3),
  bed('corridor', 'machine', 'lampBuzz', 0.25, { pan: 0.3 }),
  ...beat('corridor', [0.5, 1.25, 2, 2.75, 3.5, 4.25], 'footstep', 0.22),
  hit('corridor', 1.6, 'clink', 0.3, { pan: -0.5 }),
  hit('corridor', 3.9, 'pipeKnock', 0.3, { pan: 0.7 }),

  bed('machine', 'pond', 'fridges', 0.35),
  hit('machine', 0.5, 'depositBeep', 0.3),
  hit('machine', 0.7, 'depositMotor', 0.35),
  hit('machine', 1.3, 'clink', 0.4, { pan: 0.2 }),
  hit('machine', 2.9, 'doorSlam', 0.7, { pan: 0.8 }),

  bed('pond', 'lecture', 'wind', 0.45),
  hit('pond', 0.9, 'surfacing', 0.55),
  hit('pond', 1.8, 'stingerScrape', 0.35, { speed: 0.8 }),

  bed('lecture', 'archive', 'lecture', 0.7),
  hit('lecture', 1.7, 'inhaledSpeech', 0.8),
  hit('lecture', 1.7, 'stingerCluster', 0.35, { speed: 0.8 }),

  bed('archive', 'hunt', 'weeping', 0.8, { pan: 0.25 }),
  bed('archive', 'silence', 'dread', 0.45),
  ...beat('archive', [2.1, 3.7, 5.2], 'breaker', 0.35),
  hit('archive', 2.5, 'wetClicks', 0.5, { pan: -0.2 }),
  hit('archive', 4.1, 'stingerScrape', 0.6),
  hit('archive', 5.2, 'whisper', 0.8, { pan: -0.8 }),

  bed('hunt', 'ceiling', 'breathing', 0.4),
  ...beat('hunt', [0.4, 1.3, 2.1, 2.8, 3.4, 3.9, 4.4, 4.8, 5.1], 'heartbeat', 0.7, { pan: 0 }),
  ...beat('hunt', [2.3, 3.7, 4.9, 6.1], 'breaker', 0.45),
  hit('hunt', 2.7, 'stingerCluster', 0.45),
  hit('hunt', 4.1, 'stingerCluster', 0.7, { speed: 1.12 }),
  hit('hunt', 4.1, 'mumble', 0.5, { speed: 0.8 }),
  hit('hunt', 5.2, 'scream', 1.1),
  hit('hunt', 5.2, 'stingerDrop', 1),

  ...beat('ceiling', [0.15, 0.95], 'crawl', 0.7, { pan: 0.4 }),
  hit('ceiling', 0.5, 'wetClicks', 0.7, { pan: 0.3 }),
  hit('ceiling', 1.3, 'stingerCluster', 0.9, { speed: 1.2 }),
  hit('ceiling', 2.1, 'scuttle', 1),
  hit('ceiling', 2.2, 'bleat', 0.8, { speed: 0.75 }),

  hit('rush', 0, 'rage', 1.1),
  ...beat('rush', [0, 0.25, 0.5, 0.75, 1, 1.2], 'monsterStep', 0.8),
  hit('rush', 0.3, 'scream', 0.8, { speed: 0.85 }),
  hit('rush', 1.35, 'breaker', 0.6),

  bed('dj', 'silence', 'chase', 0.9, { speed: 0.38 / 0.375 }),
  bed('dj', 'penguins', 'djSet', 0.7),
  ...beat('penguins', [0, 0.2, 0.42], 'squawk', 0.8),
  bed('robot', 'tub', 'robot', 0.8),
  bed('tub', 'microwave', 'bubbling', 0.8),
  bed('microwave', 'planets', 'microwaveHum', 0.6),
  hit('microwave', 0.4, 'microwavePing', 0.8),
  hit('planets', 0, 'wrongHum', 0.7),
  ...beat('team', [0, 0.17, 0.34, 0.5, 0.67, 0.84], 'footstep', 0.9, { speed: 0.9 }),
  hit('trap', 0.25, 'springSnap', 1.2),
  hit('bike', 0, 'bikeBell', 1),
  hit('bike', 0.2, 'rage', 0.9, { speed: 1.1 }),
  hit('grin', 0, 'stingerCluster', 1, { speed: 1.3 }),
  { sound: 'stingerCluster', start: CUTS[0] - 3.6, gain: 0.8, isReversed: true },

  hit('silence', 0.9, 'clink', 0.12, { pan: -0.6 }),

  hit('title', 0, 'stingerDrop', 1.2),
  hit('title', 0, 'bell', 0.5, { speed: 0.6 }),
  bed('title', 'dark', 'dread', 0.35),
  hit('title', 2.5, 'sawStart', 0.3, { pan: 0.7 }),

  bed('dark', 'gape', 'maskBreath', 0.7, { pan: -0.4 }),
  hit('dark', 0.4, 'footstep', 0.3, { pan: 0.4 }),
  hit('dark', 1.1, 'footstep', 0.5, { pan: 0.1 }),
  hit('gape', 0, 'scream', 1.3),
  hit('gape', 0, 'rage', 1),
  hit('gape', 0, 'stingerCluster', 1.1, { speed: 1.25 }),
  hit('end', 0.4, 'clink', 0.2, { pan: 0.3 }),
]

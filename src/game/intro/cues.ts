import type { LoopName, OneShotName } from '../../audio/engine/synth.ts'
import { type ShotName, getShotStart } from './shots.ts'
import { DOOR, LOCKER, MACHINE_FRONT, PHONE, STALKER } from './spots.ts'

type Place = { x: number; z: number }
type Sound = { start: number; gain: number; rate?: number; at?: Place }
export type Hit = Sound & { sound: OneShotName }
export type Bed = Sound & { sound: LoopName; seconds: number }

const hit = (shot: ShotName, age: number, sound: OneShotName, gain: number, more: Partial<Sound> = {}): Hit => ({ sound, start: getShotStart(shot) + age, gain, ...more })
const bed = (from: ShotName, to: ShotName, sound: LoopName, gain: number, more: Partial<Sound> = {}): Bed => ({ sound, start: getShotStart(from), seconds: getShotStart(to) - getShotStart(from), gain, ...more })
const beat = (shot: ShotName, ages: number[], sound: OneShotName, gain: number, more: Partial<Sound> = {}) => ages.map((age) => hit(shot, age, sound, gain, more))

export const hits: Hit[] = [
  hit('outside', 3.7, 'breaker', 1),
  hit('outside', 3.8, 'powerDown', 0.8),

  ...beat('door', [0.4, 1.1, 1.8], 'footstep', 0.35),
  ...beat('door', [2.5, 3.2], 'doorLocked', 0.9, { at: DOOR }),

  ...beat('bottles', [0.5, 1.4, 2.3, 3.2], 'footstep', 0.25),
  hit('bottles', 1.7, 'clink', 0.4),
  hit('bottles', 3.6, 'stingerScrape', 0.5, { rate: 0.8 }),
  hit('bottles', 4.5, 'wetClicks', 0.5),

  hit('machine', 1, 'clink', 0.5, { at: MACHINE_FRONT }),
  hit('machine', 1.2, 'depositMotor', 0.6, { at: MACHINE_FRONT }),
  hit('machine', 2.2, 'depositBeep', 0.6, { at: MACHINE_FRONT }),
  hit('machine', 2.7, 'bell', 0.4),

  hit('phone', 0.3, 'phone', 1, { at: PHONE }),
  hit('phone', 3.6, 'phone', 1, { at: PHONE }),
  hit('phone', 2.9, 'stingerScrape', 0.6, { rate: 0.75 }),
  hit('phone', 4.9, 'stingerCluster', 0.6),

  ...beat('corridor', [0.2, 1.1, 1.9, 2.6, 3.2, 3.8, 4.3, 4.8, 5.2], 'heartbeat', 0.9),
  ...beat('corridor', [1.9, 3.5, 5.1], 'breaker', 0.5),
  hit('corridor', 2.3, 'stingerCluster', 0.5),
  hit('corridor', 3.9, 'stingerCluster', 0.9, { rate: 1.15 }),
  hit('corridor', 5.2, 'whisper', 1),

  hit('locker', 0, 'lockerClose', 0.8),
  hit('locker', 0.9, 'bikeBell', 0.6, { at: { x: LOCKER.x - 9, z: LOCKER.z + 1.4 } }),
  ...beat('locker', [2.7, 3.4, 4.1, 4.8], 'monsterStep', 1, { at: { x: LOCKER.x - 1.5, z: LOCKER.z + 1.4 } }),
  hit('locker', 5.4, 'sniff', 1, { at: { x: LOCKER.x, z: LOCKER.z + 1 } }),
  ...beat('locker', [1.2, 2.2, 3.1, 3.9, 4.6, 5.2, 5.8, 6.3], 'heartbeat', 0.8),

  hit('end', 0, 'stingerDrop', 1.1),
  ...beat('end', [1, 2, 3], 'heartbeat', 0.9),
].sort((a, b) => a.start - b.start)

export const beds: Bed[] = [
  bed('outside', 'door', 'wind', 0.8),
  bed('door', 'machine', 'hvac', 0.4),
  bed('door', 'end', 'dread', 0.45),
  bed('machine', 'exit', 'fridges', 0.4),
  bed('exit', 'phone', 'wind', 0.5),
  bed('corridor', 'locker', 'breathing', 0.6, { at: STALKER }),
  { sound: 'freewheel', start: getShotStart('locker') + 0.5, seconds: 2.4, gain: 0.9, at: { x: LOCKER.x - 7, z: LOCKER.z + 1.4 } },
  { sound: 'maskBreath', start: getShotStart('locker') + 0.6, seconds: 5.9, gain: 0.35 },
]

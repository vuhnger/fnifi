import type { LecturerState, LecturerView } from '../../../shared/game/state.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { type Listener, occlusionBetween, playAt, type Sound } from '../engine/places.ts'
import { Stride } from './stride.ts'

const STRIDE_LENGTH = 1.05
const FAST_SPEED = 3
const HAND_HEIGHT = 1.6
const LINE_STROKES = [7, 16] as const

const stateSounds: Partial<Record<LecturerState, readonly Sound[]>> = {
  stare: [['jointCrack', 0.7, 0.75]],
  rage: [['chalkScreech', 1.3, 1], ['inhaledScream', 0.9, 0.8]],
  attack: [['tornScream', 1, 0.85]],
  search: [['inhaledSpeech', 0.8, 0.7]],
  stunned: [['cough', 1, 0.75], ['clatter', 0.5, 1.6]],
}

export class LecturerSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private readonly stride = new Stride(STRIDE_LENGTH)
  private previous: LecturerView | null = null
  private untilStroke = 0
  private strokes = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, lecturer: LecturerView | null, listener: Listener) {
    const { previous } = this
    this.previous = lecturer
    if (!lecturer) return
    const occluded = occlusionBetween(listener, lecturer)
    if (previous?.state !== lecturer.state) for (const sound of stateSounds[lecturer.state] ?? []) playAt(this.engine, sound, lecturer, HAND_HEIGHT, occluded)
    if (this.stride.complete(previous, lecturer)) playAt(this.engine, ['hardStep', lecturer.speed > FAST_SPEED ? 1.2 : 0.6, 0.85], lecturer, 0, occluded)
    if (lecturer.state === 'write') this.write(dt, lecturer, occluded)
  }

  private write(dt: number, lecturer: LecturerView, occluded: number) {
    this.untilStroke -= dt
    if (this.untilStroke > 0) return
    const isPausing = this.strokes === 0
    this.strokes = isPausing ? Math.round(between(this.rng, ...LINE_STROKES)) : this.strokes - 1
    this.untilStroke = isPausing ? between(this.rng, 0.4, 0.9) : between(this.rng, 0.09, 0.26)
    playAt(this.engine, ['chalk', between(this.rng, 0.5, 1), between(this.rng, 0.9, 1.15)], lecturer, HAND_HEIGHT, occluded)
  }
}

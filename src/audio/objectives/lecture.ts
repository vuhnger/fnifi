import { type Rng, between, createRng } from '../../../shared/common/rng.ts'
import { LECTURE } from '../../../shared/game/rules.ts'
import type { LectureView } from '../../../shared/game/state.ts'
import { findHall } from '../../../shared/objectives/halls.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'

const SPEAKER_HEIGHT = 1.9
const TALK_SECONDS = [1.5, 2.3] as const
const PAUSED_SECONDS = 2.6
const WRONG_AT = 0.4
const LOWEST_RATE = 0.52

export class LectureSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private stage: LectureView['stage'] | null = null
  private untilWord = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, lecture: LectureView | null, listener: Listener) {
    const hall = lecture && findHall(lecture.floor, lecture.room)
    if (lecture && hall) {
      const speaker = { ...spotAbove(hall, SPEAKER_HEIGHT), occluded: occlusionBetween(listener, hall) }
      if (lecture.stage === 'cut' && this.stage === 'watch') this.engine.play('powerDown', { ...speaker, gain: 0.9, rate: 1.6 })
      this.untilWord -= dt
      if (lecture.stage === 'watch' && this.untilWord <= 0) this.speak(lecture, speaker)
    }
    this.stage = lecture?.stage ?? null
  }

  private speak({ shown, missing }: LectureView, speaker: ReturnType<typeof spotAbove> & { occluded: number }) {
    const wrongness = Math.max(0, (shown / LECTURE.seconds - WRONG_AT) / (1 - WRONG_AT))
    this.untilWord = missing.length > 0 ? PAUSED_SECONDS : between(this.rng, ...TALK_SECONDS)
    if (missing.length > 0) this.engine.play('whisper', { ...speaker, gain: 1, rate: 0.6 })
    else if (this.rng() < wrongness * 0.45) this.engine.play('inhaledSpeech', { ...speaker, gain: 0.9, rate: between(this.rng, 0.7, 0.9) })
    else this.engine.play('mumble', { ...speaker, gain: 1, rate: 1.05 - wrongness * (1.05 - LOWEST_RATE) })
  }
}

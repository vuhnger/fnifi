import { distance } from '../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../shared/common/rng.ts'
import type { PossessionState, PossessionView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

type Utterance = readonly [name: OneShotName, gain: number, rate: number]

const STRIDE = 0.92
const RUN_SPEED = 4
const MOUTH_HEIGHT = 1.55
const BREATH_SECONDS = [1.1, 2.1] as const
const WHISPER_SECONDS = [1.6, 3.4] as const

const breaths: Record<PossessionState, readonly Utterance[]> = {
  waking: [['inhaledSpeech', 0.7, 0.55], ['jointCrack', 0.8, 0.8]],
  hunt: [['inhaledSpeech', 1, 1.35], ['cough', 0.6, 0.55], ['inhaledSpeech', 1, 0.62]],
  search: [['sniff', 0.9, 0.7], ['mumble', 0.8, 0.55], ['jointCrack', 0.7, 0.9]],
  stunned: [['wetClicks', 0.8, 0.6], ['cough', 0.8, 0.7]],
  gloat: [['chuckle', 0.9, 0.55], ['wetClicks', 0.8, 0.7]],
}

export class PossessedSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private previous: PossessionView | null = null
  private walked = 0
  private untilBreath = 0
  private untilWhisper = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, possession: PossessionView | null, listener: Listener, isOwn: boolean) {
    if (possession) {
      const occluded = occlusionBetween(listener, possession)
      const utter = ([name, gain, rate]: Utterance, height: number) => this.engine.play(name, { ...spotAbove(possession, height), gain, rate, occluded })
      this.walk(possession, utter)
      this.breathe(dt, possession.state, utter)
      if (isOwn) this.whisper(dt)
    }
    this.previous = possession
  }

  private walk(possession: PossessionView, utter: (utterance: Utterance, height: number) => void) {
    if (this.previous?.floor !== possession.floor) return
    this.walked += Math.min(STRIDE, distance(possession, this.previous))
    if (this.walked < STRIDE) return
    this.walked -= STRIDE
    const isRunning = possession.speed > RUN_SPEED
    utter(['monsterStep', isRunning ? 1 : 0.6, between(this.rng, 1.2, 1.4)], 0)
    utter(['drag', isRunning ? 0.2 : 0.35, 2.1], 0)
  }

  private breathe(dt: number, state: PossessionState, utter: (utterance: Utterance, height: number) => void) {
    if ((this.untilBreath -= dt) > 0) return
    this.untilBreath = between(this.rng, ...BREATH_SECONDS)
    const [name, gain, rate] = breaths[state][Math.floor(this.rng() * breaths[state].length)]
    utter([name, gain, rate * between(this.rng, 0.93, 1.07)], MOUTH_HEIGHT)
  }

  private whisper(dt: number) {
    if ((this.untilWhisper -= dt) > 0) return
    this.untilWhisper = between(this.rng, ...WHISPER_SECONDS)
    this.engine.play('whisper', { gain: 0.8, rate: between(this.rng, 0.5, 0.8) })
  }
}

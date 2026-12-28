import { distance } from '../../../shared/common/math.ts'
import { type Rng, between, createRng, pick } from '../../../shared/common/rng.ts'
import type { SceneView } from '../../../shared/game/state.ts'
import { readPack } from '../../../shared/monster/pack.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { type Listener, occlusionBetween, playAt, type Sound } from '../engine/places.ts'

const EARSHOT = 18
const STEPS = { each: 1.1, most: 9 }
const MOUTH_HEIGHT = 0.75
const VOICE_SECONDS = [1.2, 3.2] as const
const BREATH_SECONDS = [3.5, 7] as const

const voices: readonly Sound[] = [['mumble', 0.8, 1.4], ['mumble', 0.7, 1.55], ['chuckle', 0.7, 1.4], ['cough', 0.6, 1.4], ['sniff', 0.7, 1.3]]
const breaths: readonly Sound[] = [['sniff', 0.5, 0.9], ['longBreath', 0.35, 1.5]]

export class CrowdSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private untilStep = 0
  private untilVoice = 1

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, scene: SceneView | null, listener: Listener) {
    if (scene?.kind !== 'crowd') return
    const near = readPack(scene.pack).filter((figure) => distance(figure, listener) < EARSHOT)
    if (near.length === 0) return
    const moving = near.filter(({ mode }) => mode !== 'rest' && mode !== 'cling')
    this.untilStep -= dt * Math.min(STEPS.most, moving.length * STEPS.each)
    if (this.untilStep <= 0 && moving.length > 0) {
      this.untilStep = between(this.rng, 0.5, 1.5)
      this.utter(['footstep', 0.8, between(this.rng, 1.5, 1.9)], pick(this.rng, moving), 0, listener)
    }
    this.untilVoice -= dt
    if (this.untilVoice > 0) return
    const isResting = moving.length === 0
    const [least, most] = isResting ? BREATH_SECONDS : VOICE_SECONDS
    this.untilVoice = between(this.rng, least, most)
    this.utter(pick(this.rng, isResting ? breaths : voices), pick(this.rng, near), MOUTH_HEIGHT, listener)
  }

  private utter(sound: Sound, place: Listener, height: number, listener: Listener) {
    playAt(this.engine, sound, place, height, occlusionBetween(listener, place))
  }
}

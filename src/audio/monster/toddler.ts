import { distance } from '../../../shared/common/math.ts'
import { type Rng, between, createRng, pick } from '../../../shared/common/rng.ts'
import type { MusicBoxView, SceneView, ToddlerMood, ToddlerView } from '../../../shared/game/state.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, playAt, type Sound, spotAbove } from '../engine/places.ts'

const TUNE_SECONDS = 5
const TIRED_SECONDS = 6
const CRAWL_LENGTH = 1.15
const MOUTH_HEIGHT = 2.6
const CRYING = { gain: 1.3, rate: 0.62 }
const BREATH_SECONDS = [3.4, 5.2] as const

const breaths: Record<'calm' | 'asleep', readonly Sound[]> = {
  calm: [['sniff', 1, 0.5], ['longBreath', 0.8, 0.7], ['murmur', 0.8, 0.5], ['wetClicks', 0.5, 0.45]],
  asleep: [['longBreath', 1.2, 0.45], ['longBreath', 1, 0.5]],
}
const ASLEEP: ReadonlySet<ToddlerMood> = new Set<ToddlerMood>(['doze', 'sleep'])

export class ToddlerSounds {
  private readonly engine: Pick<AudioEngine, 'play' | 'loop'>
  private readonly rng: Rng
  private readonly untilTune: number[] = []
  private crying: LoopHandle | null = null
  private last: ToddlerView | null = null
  private travelled = 0
  private untilBreath = 2

  constructor(engine: Pick<AudioEngine, 'play' | 'loop'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, scene: SceneView | null, listener: Listener) {
    if (scene?.kind !== 'toddler') return this.end()
    scene.boxes.forEach((box, index) => this.play(dt, box, index, listener))
    this.crawl(scene, listener)
    this.cry(scene, listener)
    this.breathe(dt, scene, listener)
    this.last = scene
  }

  end() {
    this.crying?.stop(0.4)
    this.crying = this.last = null
  }

  private play(dt: number, box: MusicBoxView, index: number, listener: Listener) {
    this.untilTune[index] = box.left > 0 ? (this.untilTune[index] ?? 0) - dt : 0
    if (box.left === 0 || this.untilTune[index] > 0) return
    const rate = box.left < TIRED_SECONDS ? 0.62 : 0.94 + index * 0.03
    this.untilTune[index] = TUNE_SECONDS / rate
    playAt(this.engine, ['musicBox', 0.9, rate], box, 0.5, occlusionBetween(listener, box))
  }

  private crawl(scene: ToddlerView, listener: Listener) {
    this.travelled += this.last ? Math.min(CRAWL_LENGTH, distance(this.last, scene)) : 0
    if (this.travelled < CRAWL_LENGTH) return
    this.travelled -= CRAWL_LENGTH
    const occluded = occlusionBetween(listener, scene)
    playAt(this.engine, ['monsterStep', 1.3, between(this.rng, 0.42, 0.5)], scene, 0, occluded)
    playAt(this.engine, ['drag', 0.6, between(this.rng, 0.5, 0.6)], scene, 0, occluded)
  }

  private cry(scene: ToddlerView, listener: Listener) {
    if (scene.mood !== 'sulk') {
      this.crying?.stop(0.8)
      this.crying = null
      return
    }
    const { x, y, z } = spotAbove(scene, MOUTH_HEIGHT)
    this.crying ??= this.engine.loop('childCrying', { x, y, z, ...CRYING })
    this.crying.move(x, y, z)
    this.crying.occlude(occlusionBetween(listener, scene))
  }

  private breathe(dt: number, scene: ToddlerView, listener: Listener) {
    if ((this.untilBreath -= dt) > 0) return
    this.untilBreath = between(this.rng, ...BREATH_SECONDS)
    playAt(this.engine, pick(this.rng, breaths[ASLEEP.has(scene.mood) ? 'asleep' : 'calm']), scene, MOUTH_HEIGHT, occlusionBetween(listener, scene))
  }
}

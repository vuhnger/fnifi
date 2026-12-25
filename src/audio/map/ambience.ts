import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { approach } from '../../../shared/common/math.ts'
import { createRng, type Rng } from '../../../shared/common/rng.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { chooseDistant } from './distant.ts'
import { ease, type Layer, layers, MIN_GAP_SECONDS, moodFor, nextPause, type SoundscapeState } from './mood.ts'
import { SECOND_THUMP } from '../player/score.ts'
import { Rhythm } from '../player/rhythm.ts'
import { remember } from '../engine/recent.ts'
import type { OneShotName } from '../engine/synth.ts'

export type { SoundscapeState } from './mood.ts'

const MIX_INTERVAL = 0.1
const FACADE_Z = 18
const CALM_LIMIT = 0.6
const AUDIBLE_HEART = 0.03
export const REMEMBERED_SOUNDS = 5

type Speaker = Pick<AudioEngine, 'play' | 'loop' | 'throb'>

export const throbAt = (seconds: number) => {
  const thump = (since: number) => (since < 0 ? 0 : Math.min(1, since / 0.03) * Math.exp(-since * 9))
  return Math.min(1, 1.3 * Math.max(thump(seconds), 0.75 * thump(seconds - SECOND_THUMP)))
}

export class Soundscape {
  private readonly engine: Speaker
  private readonly rng: Rng
  private readonly handles = new Map<Layer, LoopHandle>()
  private readonly gains: Record<Layer, number> = { hvac: 0, lampBuzz: 0, wind: 0, dread: 0, chase: 0, breathing: 0, blood: 0 }
  private sinceMix = MIX_INTERVAL
  private readonly rhythm: Rhythm
  private sinceBeat = Infinity
  private force = 0
  private wait = MIN_GAP_SECONDS * 2
  private hushed = false
  private hush = 0
  private recent: readonly OneShotName[] = []

  constructor(engine: Speaker, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
    this.rhythm = new Rhythm(seed)
  }

  get throb() {
    return this.force * throbAt(this.sinceBeat)
  }

  update(dt: number, state: SoundscapeState) {
    this.hush += ((this.hushed && !state.chased ? 1 : 0) - this.hush) * approach(dt, 1 / 4)
    const mood = moodFor(state, this.hush)
    for (const layer of layers) this.gains[layer] = ease(layer, this.gains[layer], mood.gains[layer], dt)
    this.pulse(dt, mood.heartBpm, mood.heartGain, state.chased)
    this.haunt(dt, state)
    this.sinceMix += dt
    if (this.sinceMix < MIX_INTERVAL) return
    this.sinceMix = 0
    for (const layer of layers) this.handle(layer).gain(this.gains[layer], MIX_INTERVAL * 3)
    this.handle('breathing').rate(mood.breathRate)
    this.handle('hvac').rate(mood.humRate)
    this.handle('lampBuzz').rate(mood.humRate)
    this.handle('wind').move(state.x, state.floor * FLOOR_HEIGHT + 2.5, FACADE_Z)
  }

  dispose() {
    for (const handle of this.handles.values()) handle.stop(0.4)
    this.handles.clear()
  }

  private handle(layer: Layer) {
    const existing = this.handles.get(layer)
    if (existing) return existing
    const place = layer === 'wind' ? { x: 0, z: FACADE_Z } : {}
    const created = this.engine.loop(layer, { gain: 0, ...place })
    this.handles.set(layer, created)
    return created
  }

  private pulse(dt: number, bpm: number, gain: number, isChased: boolean) {
    this.sinceBeat += dt
    const beat = this.rhythm.advance((dt * bpm) / 60, isChased)
    if (!beat) return
    this.force = gain > AUDIBLE_HEART ? gain : 0
    if (this.force === 0) return
    this.sinceBeat = 0
    this.engine.play('heartbeat', { gain: gain * beat.force, rate: (0.9 + bpm / 700) * beat.pitch })
    this.engine.throb(gain)
  }

  private haunt(dt: number, state: SoundscapeState) {
    if (state.chased || state.tension > CALM_LIMIT) return
    this.wait -= dt
    if (this.wait > 0) return
    const distant = chooseDistant(this.rng, state, this.recent)
    if (distant) {
      this.engine.play(distant.name, distant)
      this.recent = remember(this.recent, distant.name, REMEMBERED_SOUNDS)
    }
    const pause = nextPause(this.rng, state.night)
    this.wait = pause.seconds
    this.hushed = pause.hush
  }
}

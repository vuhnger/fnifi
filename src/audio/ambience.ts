import { FLOOR_HEIGHT } from '../../shared/building.ts'
import { approach } from '../../shared/math.ts'
import { createRng, type Rng } from '../../shared/rng.ts'
import type { AudioEngine, LoopHandle } from './engine.ts'
import { chooseDistant } from './distant.ts'
import { ease, type Layer, layers, MIN_GAP_SECONDS, moodFor, nextPause, type SoundscapeState } from './mood.ts'
import type { OneShotName } from './synth.ts'

export type { SoundscapeState } from './mood.ts'

const MIX_INTERVAL = 0.1
const FACADE_Z = 18
const CALM_LIMIT = 0.6
const AUDIBLE_HEART = 0.03

export class Soundscape {
  private readonly engine: Pick<AudioEngine, 'play' | 'loop'>
  private readonly rng: Rng
  private readonly handles = new Map<Layer, LoopHandle>()
  private readonly gains: Record<Layer, number> = { hvac: 0, lampBuzz: 0, wind: 0, dread: 0, chase: 0, breathing: 0 }
  private sinceMix = MIX_INTERVAL
  private beat = 0
  private wait = MIN_GAP_SECONDS * 2
  private hushed = false
  private hush = 0
  private previous: OneShotName | null = null

  constructor(engine: Pick<AudioEngine, 'play' | 'loop'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, state: SoundscapeState) {
    this.hush += ((this.hushed && !state.chased ? 1 : 0) - this.hush) * approach(dt, 1 / 4)
    const mood = moodFor(state, this.hush)
    for (const layer of layers) this.gains[layer] = ease(layer, this.gains[layer], mood.gains[layer], dt)
    this.pulse(dt, mood.heartBpm, mood.heartGain)
    this.haunt(dt, state)
    this.sinceMix += dt
    if (this.sinceMix < MIX_INTERVAL) return
    this.sinceMix = 0
    for (const layer of layers) this.handle(layer).gain(this.gains[layer], MIX_INTERVAL * 3)
    this.handle('breathing').rate(mood.breathRate)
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

  private pulse(dt: number, bpm: number, gain: number) {
    this.beat += (dt * bpm) / 60
    if (this.beat < 1) return
    this.beat %= 1
    if (gain > AUDIBLE_HEART) this.engine.play('heartbeat', { gain, rate: 0.9 + bpm / 700 })
  }

  private haunt(dt: number, state: SoundscapeState) {
    if (state.chased || state.tension > CALM_LIMIT) return
    this.wait -= dt
    if (this.wait > 0) return
    const distant = chooseDistant(this.rng, state, this.previous)
    if (distant) this.engine.play(distant.name, distant)
    this.previous = distant?.name ?? null
    const pause = nextPause(this.rng, state.night)
    this.wait = pause.seconds
    this.hushed = pause.hush
  }
}

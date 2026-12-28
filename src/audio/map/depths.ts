import type { DiveView } from '../../../shared/game/state.ts'
import { type Rng, between, createRng, pick } from '../../../shared/common/rng.ts'
import { TAU } from '../../../shared/common/math.ts'
import { POND_FLOOR, type WaterPoint, isInPond, span } from '../../../shared/map/pond.ts'
import { filter, finish, mix, ramp, type Recipe, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, type Sound, spotAbove } from '../engine/places.ts'

type Engine = Pick<AudioEngine, 'play' | 'loop' | 'submerge'>
type Depths = Listener & { y: number; isDry: boolean; lungs: number; dive: DiveView | null }

const BREATH_SECONDS = { calm: 3.6, choking: 0.9 }
const LOW_LUNGS = 0.25
const CREAK_SECONDS = [7, 19] as const
const CREAKS: readonly Sound[] = [['metalMoan', 0.7, 0.55], ['metalMoan', 0.5, 0.42], ['pipeKnock', 0.8, 0.5], ['hollowMoan', 0.35, 0.4], ['spineCreak', 0.5, 0.45]]
const NEARBY = 11
const HAIR_SECONDS = 2.4

const bubble = (out: Float32Array, rate: number, rng: Rng, time: number, gain: number) => {
  const size = rng()
  strike(out, rate, time, gain, [[1150 - size * 850, 0.014 + size * 0.045, 1], [1500 - size * 1050, 0.01, 0.4]])
}

export const exhale: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.5
  const out = tape(rate, seconds)
  const air = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0, 0.12, 0.7))
  mix(out, filter(air, rate, 'band', (t) => 420 - t * 130, { q: 1.2 }), 0.35)
  for (let index = 0; index < 34; index++) {
    const time = 0.02 + rng() ** 1.6 * 1.3
    bubble(out, rate, rng, time, between(rng, 0.25, 0.8) * (1 - ramp(time, 0.5, 1.5) * 0.8))
  }
  return finish(out, rate, 0.7)
}

export const plunge: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 2.4
  const out = tape(rate, seconds)
  strike(out, rate, 0.01, 1, [[62, 0.16, 1], [118, 0.09, 0.6]])
  const splash = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0, 0.02) * Math.exp(-t * 5))
  mix(out, filter(splash, rate, 'low', (t) => 3200 * Math.exp(-t * 4) + 240), 0.9)
  for (let index = 0; index < 90; index++) {
    const time = 0.08 + rng() ** 1.8 * 2.1
    bubble(out, rate, rng, time, between(rng, 0.1, 0.5) * Math.exp(-time * 0.9))
  }
  return finish(out, rate, 0.85)
}

export class DepthSounds {
  private readonly engine: Engine
  private readonly rng: Rng
  private loop: LoopHandle | null = null
  private untilBreath = 1
  private untilCreak = 5
  private untilHair = 0

  constructor(engine: Engine, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, { dive, ...listener }: Depths) {
    const isUnder = isInPond(listener) && !listener.isDry
    this.engine.submerge(isUnder)
    if (!isInPond(listener)) return this.end()
    this.loop ??= this.engine.loop('bubbling', { gain: 0 })
    this.loop.gain(isUnder ? 0.42 : 0.12, 0.3)
    this.loop.rate(0.42)
    if (isUnder) this.breathe(dt, listener.lungs)
    this.creak(dt, listener)
    if (dive) this.brush(dt, listener, dive)
  }

  end() {
    this.engine.submerge(false)
    this.loop?.stop(0.5)
    this.loop = null
  }

  private breathe(dt: number, lungs: number) {
    this.untilBreath -= dt
    if (this.untilBreath > 0) return
    const strain = 1 - Math.min(1, lungs / LOW_LUNGS)
    this.untilBreath = (BREATH_SECONDS.calm + (BREATH_SECONDS.choking - BREATH_SECONDS.calm) * strain) * between(this.rng, 0.9, 1.1)
    this.engine.play('exhale', { gain: 0.45 + strain * 0.35, rate: 0.9 + strain * 0.25 })
  }

  private creak(dt: number, { x, y, z }: Pick<Depths, 'x' | 'y' | 'z'>) {
    this.untilCreak -= dt
    if (this.untilCreak > 0) return
    this.untilCreak = between(this.rng, ...CREAK_SECONDS)
    const [name, gain, rate] = pick(this.rng, CREAKS)
    const angle = this.rng() * TAU
    this.engine.play(name, { x: x + Math.cos(angle) * 9, y: y - 4, z: z + Math.sin(angle) * 9, gain, rate, occluded: 0.3 })
  }

  private brush(dt: number, listener: Pick<Depths, 'floor' | 'x' | 'y' | 'z'>, { lurker }: DiveView) {
    this.untilHair -= dt
    const at = spotUnder(lurker)
    if (lurker.state === 'lurk' || this.untilHair > 0 || span(at, listener) > NEARBY) return
    this.untilHair = HAIR_SECONDS * between(this.rng, 0.8, 1.4)
    this.engine.play('crawl', { ...at, gain: 0.7, rate: 0.5 })
  }
}

export const spotUnder = ({ x, y, z }: WaterPoint) => spotAbove({ floor: POND_FLOOR, x, z }, y)

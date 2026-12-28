import type { FollowerView, Snapshot } from '../../../shared/game/state.ts'
import { type Rng, between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, mix, puff, type Recipe, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { corridor, room } from '../engine/materials.ts'
import { type Listener, occlusionBetween, playAt } from '../engine/places.ts'
import { Stride } from './stride.ts'

const METRES_PER_STEP = 0.72
const MOUTH_HEIGHT = 1.55
const CHATTER_SECONDS = { near: 2.2, far: 9 }
const NECK_SECONDS = 7

export const teethChatter: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.7, 0.9)
  const out = tape(rate, seconds + 0.1)
  const tooth = between(rng, 1900, 2300)
  for (let time = 0.02; time < seconds; time += between(rng, 0.058, 0.078)) {
    const force = swell(time, 0, seconds * 0.35, seconds) * between(rng, 0.6, 1)
    strike(out, rate, time, force, [[tooth, 0.006, 1], [tooth * 1.72, 0.004, 0.7], [between(rng, 480, 560), 0.011, 0.5]])
  }
  const breath = shape(filter(whiteNoise(rate, seconds, rng), rate, 'band', 1500, { q: 1.1 }), rate, (t) => swell(t, 0, seconds * 0.6, seconds) * (0.6 + 0.4 * Math.sin(t * 92)))
  mix(out, breath, 0.09)
  return finish(echo(out, rate, room), rate, 0.75)
}

export const snowStep: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.36)
  strike(out, rate, 0.004, 0.5, [[between(rng, 70, 90), 0.03, 1]])
  for (let grain = 0; grain < 38; grain++) {
    const time = 0.01 + between(rng, 0, 1) ** 1.4 * 0.3
    puff(out, rate, rng, time, between(rng, 0.004, 0.014), swell(time, 0, 0.06, 0.34) * between(rng, 0.4, 1), between(rng, 900, 3200), 2.2)
  }
  return finish(echo(out, rate, corridor), rate, 0.8)
}

export class FollowerSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private readonly stride = new Stride(METRES_PER_STEP)
  private previous: FollowerView | null = null
  private untilChatter = 0
  private untilBreath = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, { follower, chill }: Pick<Snapshot, 'follower' | 'chill'>, listener: Listener) {
    this.untilChatter -= dt
    this.untilBreath -= dt
    if (chill > 0) this.shiver(chill)
    else if (follower) this.approach(follower, occlusionBetween(listener, follower))
    this.previous = follower
  }

  private isDue(nearness: number) {
    if (this.untilChatter > 0) return false
    const { near, far } = CHATTER_SECONDS
    this.untilChatter = (far + (near - far) * nearness) * between(this.rng, 0.75, 1.25)
    return true
  }

  private shiver(chill: number) {
    if (this.isDue(chill)) this.engine.play('teethChatter', { gain: 0.1 + chill * 0.4, rate: 0.96 + chill * 0.1 })
    if (chill < 1 || this.untilBreath > 0) return
    this.untilBreath = NECK_SECONDS
    this.engine.play('longBreath', { gain: 0.55, rate: 1.25 })
  }

  private approach(follower: FollowerView, occluded: number) {
    if (follower.state === 'reach' && this.previous?.state !== 'reach') playAt(this.engine, ['inhaledSpeech', 1.1, 0.75], follower, MOUTH_HEIGHT, occluded)
    if (this.stride.complete(this.previous, follower)) playAt(this.engine, ['snowStep', 0.9, between(this.rng, 0.92, 1.06)], follower, 0, occluded)
    if (this.isDue(0.7)) playAt(this.engine, ['teethChatter', 0.8, 0.82], follower, MOUTH_HEIGHT, occluded)
  }
}

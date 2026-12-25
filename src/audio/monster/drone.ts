import { distance } from '../../../shared/common/math.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import type { DroneState, DroneView } from '../../../shared/game/state.ts'
import { bow, cyclic, drift, echo, filter, finish, finishLoop, mix, puff, type Recipe, saturate, shape, strike, tape, whiteNoise } from '../engine/dsp.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { hall } from '../engine/materials.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'

const LOOP_SECONDS = 1.2
const BLADE_HERTZ = [233, 241, 252, 262]
const FLIGHT_HEIGHT = 1.6
const REACH = 70
const PITCH: Record<DroneState, number> = { absent: 0, hunt: 0.86, aim: 1.05, dive: 1.5 }

export const propellers: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, LOOP_SECONDS)
  for (const hertz of BLADE_HERTZ) {
    const wobble = drift(rng, LOOP_SECONDS, 3)
    const pitch = cyclic(hertz, LOOP_SECONDS)
    const motor = tape(rate, LOOP_SECONDS)
    bow(motor, rate, () => pitch, 0.32, rng())
    mix(out, shape(motor, rate, (t) => 1 + wobble(t) * 0.35))
  }
  mix(out, filter(whiteNoise(rate, LOOP_SECONDS, rng), rate, 'band', 1900, { q: 0.8, loop: true }), 0.4)
  return finishLoop(filter(saturate(out, 1.4), rate, 'high', 180, { loop: true }), rate, 0.75)
}

export const explosion: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 2.2
  const out = tape(rate, seconds)
  const blast = shape(whiteNoise(rate, seconds, rng), rate, (t) => Math.min(1, t / 0.003) * (Math.exp(-5 * t) + 0.3 * Math.exp(-2 * t)))
  mix(out, filter(blast, rate, 'low', (t) => 220 + 4800 * Math.exp(-6 * t)), 3)
  strike(out, rate, 0.003, 1.6, [[38, 0.3, 1], [61, 0.2, 0.8], [97, 0.1, 0.5]])
  for (let shard = 0; shard < 16; shard++) puff(out, rate, rng, between(rng, 0.25, 1.4), 0.012, between(rng, 0.05, 0.2), between(rng, 1800, 4600), 3)
  return finish(saturate(echo(out, rate, hall), 5), rate, 0.98)
}

export class DroneSounds {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private loop: LoopHandle | null = null

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update(drone: DroneView | null, listener: Listener) {
    if (!drone || distance(drone, listener) > REACH) return this.end()
    const { x, y, z } = spotAbove(drone, FLIGHT_HEIGHT)
    this.loop ??= this.engine.loop('propellers', { x, y, z })
    this.loop.move(x, y, z)
    this.loop.rate(PITCH[drone.state] + drone.speed * 0.025)
    this.loop.occlude(occlusionBetween(listener, drone))
  }

  end() {
    this.loop?.stop(0.05)
    this.loop = null
  }
}

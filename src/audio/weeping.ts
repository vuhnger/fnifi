import { FLOOR_HEIGHT, heightAt, spiralCenter, stairs } from '../../shared/building.ts'
import { clamp, distance } from '../../shared/math.ts'
import { WEEPING_SPOT } from '../../shared/mourners.ts'
import { between, createRng, type Rng } from '../../shared/rng.ts'
import type { MonsterView } from '../../shared/state.ts'
import type { AudioEngine, LoopHandle } from './engine.ts'
import { type Listener, occlusionBetween, spotAbove } from './places.ts'

const REACH = 34
const REACH_UPSTAIRS = 18
const CLOSE = 7
const DUCKING_RANGE = 14
const UPSTAIRS_GAIN = 0.35
const CLOSE_GAIN = 1.5

const mouth = spotAbove(WEEPING_SPOT, 0.9)
const landing = spiralCenter(stairs.find(({ id }) => id === 'spiral')!)
const stairwell = spotAbove({ floor: WEEPING_SPOT.floor, ...landing }, 1.5)

const mix = (from: number, to: number, share: number) => from + (to - from) * share

const descentOf = ({ floor, x, z }: Listener) => clamp(-heightAt(floor, x, z) / FLOOR_HEIGHT, 0, 1)

function occlusionAlong(listener: Listener, descent: number) {
  if (descent === 1) return occlusionBetween(listener, WEEPING_SPOT)
  return mix(occlusionBetween({ floor: 0, ...landing }, WEEPING_SPOT), occlusionBetween({ floor: WEEPING_SPOT.floor, ...landing }, WEEPING_SPOT), descent)
}

function loudnessAt(listener: Listener, descent: number, monster: MonsterView) {
  const closeness = clamp(1 - distance(listener, WEEPING_SPOT) / CLOSE, 0, 1) * descent
  const isMonsterNear = monster.state !== 'absent' && monster.floor === listener.floor
  const ducked = isMonsterNear ? 0.4 + 0.6 * clamp(distance(listener, monster) / DUCKING_RANGE, 0, 1) : 1
  return (mix(UPSTAIRS_GAIN, 1, descent) + (CLOSE_GAIN - 1) * closeness) * ducked
}

export class Weeping {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private readonly rng: Rng
  private loop: LoopHandle | null = null
  private untilSilence: number
  private silence = 0
  private untilChange = 0
  private strength = 1

  constructor(engine: Pick<AudioEngine, 'loop'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
    this.untilSilence = between(this.rng, 1, 6)
  }

  update(dt: number, listener: Listener, monster: MonsterView) {
    const descent = descentOf(listener)
    if (listener.floor > 0 || distance(listener, descent > 0 ? mouth : stairwell) > (descent > 0 ? REACH : REACH_UPSTAIRS)) return this.end()
    this.loop ??= this.engine.loop('weeping', { ...stairwell, gain: 0 })
    this.fallSilent(dt, descent === 1 && distance(listener, WEEPING_SPOT) < CLOSE)
    this.vary(dt, this.loop)
    this.loop.move(mix(stairwell.x, mouth.x, descent), mix(stairwell.y, mouth.y, descent), mix(stairwell.z, mouth.z, descent))
    this.loop.occlude(occlusionAlong(listener, descent))
    if (this.silence > 0) this.loop.gain(0, 0.02)
    else this.loop.gain(loudnessAt(listener, descent, monster) * this.strength, 0.4)
  }

  end() {
    this.loop?.stop(0.6)
    this.loop = null
  }

  private fallSilent(dt: number, isClose: boolean) {
    this.silence -= dt
    if (!isClose || this.silence > 0) return
    this.untilSilence -= dt
    if (this.untilSilence > 0) return
    this.silence = between(this.rng, 4, 10)
    this.untilSilence = between(this.rng, 14, 40)
  }

  private vary(dt: number, loop: LoopHandle) {
    this.untilChange -= dt
    if (this.untilChange > 0) return
    this.untilChange = between(this.rng, 4, 11)
    this.strength = between(this.rng, 0.75, 1)
    loop.rate(between(this.rng, 0.93, 1.05))
  }
}

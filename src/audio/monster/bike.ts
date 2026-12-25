import { between, createRng } from '../../../shared/common/rng.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import { drift, echo, filter, finish, finishLoop, hum, mix, type Mode, puff, type Recipe, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { smallHall, strikeRatchet } from '../engine/materials.ts'
import { spotAbove } from '../engine/places.ts'

export const freewheel: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 680, { q: 0.9, loop: true })
  const roughness = drift(rng, seconds, 5)
  shape(out, rate, (t) => 0.035 + roughness(t) * 0.015)
  strikeRatchet(out, rate, rng, 51, 0.7, [[2850, 0.006, 1], [4350, 0.004, 0.9], [6900, 0.003, 0.6], [910, 0.012, 0.35]], 3)
  return finishLoop(out, rate, 0.75)
}

export const chain: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.6
  const out = tape(rate, seconds)
  for (let link = 0; link < 44; link++) {
    strike(out, rate, ((link + rng() * 0.5) / 44) * seconds, between(rng, 0.06, 0.2), [[between(rng, 1900, 2500), 0.008, 1], [between(rng, 3600, 5200), 0.005, 0.8]], true)
  }
  for (let push = 0; push < 6; push++) {
    const length = between(rng, 0.2, 0.3)
    const top = between(rng, 1750, 1980) * (push % 2 === 0 ? 1 : 0.83)
    const squeak = hum(tape(rate, length), rate, (t) => top * (0.82 + 0.24 * Math.sin((Math.PI * t) / length) + 0.012 * Math.sin(t * 410)), [1, 0.45, 0.3, 0.12])
    shape(squeak, rate, (t) => swell(t, 0, length * 0.4, length) ** 1.4 * (0.72 + 0.28 * Math.sin(t * 620)))
    const start = push * 0.6 + between(rng, 0.02, 0.1)
    mix(out, squeak, push % 2 === 0 ? 0.28 : 0.17, Math.round(start * rate), true)
    strike(out, rate, start + length, 0.35, [[215, 0.03, 1], [540, 0.02, 0.7], [1320, 0.01, 0.5]], true)
  }
  return finishLoop(echo(out, rate, smallHall, true), rate, 0.7)
}

export const bikeBell: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.6)
  const dome: Mode[] = [[2290, 0.42, 1], [2304, 0.38, 0.8], [4870, 0.2, 0.6], [6120, 0.12, 0.45], [8350, 0.06, 0.3]]
  let time = 0.004
  for (let hit = 0; hit < 15; hit++) {
    const push = hit < 8 ? hit / 8 : (15 - hit) / 7
    strike(out, rate, time, between(rng, 0.35, 0.6) * (0.35 + push), dome)
    puff(out, rate, rng, time, 0.005, 0.25, 3300)
    time += 0.021 + (1 - push) * 0.022 + (hit === 7 ? 0.09 : 0)
  }
  return finish(echo(out, rate, smallHall), rate, 0.75)
}

export class BikeSounds {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private loops: { freewheel: LoopHandle; chain: LoopHandle } | null = null

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update(monster: MonsterView, occluded: number) {
    if (!monster.riding || monster.state === 'absent') return this.end(0.4)
    const { x, y, z } = spotAbove(monster, 0.4)
    this.loops ??= { freewheel: this.engine.loop('freewheel', { x, y, z, gain: 0 }), chain: this.engine.loop('chain', { x, y, z, gain: 0 }) }
    const isChasing = monster.state === 'chase'
    for (const [loop, level] of [[this.loops.freewheel, isChasing ? 0.35 : 0.9], [this.loops.chain, isChasing ? 1 : 0.4]] as const) {
      loop.move(x, y, z)
      loop.gain(Math.min(1, monster.speed / 2) * level, 0.2)
      loop.rate(0.75 + monster.speed / 9)
      loop.occlude(occluded)
    }
  }

  end(seconds = 0.1) {
    this.loops?.freewheel.stop(seconds)
    this.loops?.chain.stop(seconds)
    this.loops = null
  }
}

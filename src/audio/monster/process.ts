import { distance } from '../../../shared/common/math.ts'
import { between, createRng } from '../../../shared/common/rng.ts'
import type { PlayerView, RunView } from '../../../shared/game/state.ts'
import type { Replica } from '../../../shared/map/replica.ts'
import { REPLICA_FLOOR } from '../../../shared/map/terminals.ts'
import { cyclic, finishLoop, hum, puff, type Recipe, saturate, strike, tape } from '../engine/dsp.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, spotAbove } from '../engine/places.ts'
import type { LoopName } from '../engine/synth.ts'

const LINES = 13
const LINE_SECONDS = 0.077
const HAMMERS = 14
const KEYS = 8
const KEY_SECONDS = 0.13
const BLOCKED = 0.55
const HEIGHT = 1.4

export const hammering: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = LINES * LINE_SECONDS
  const out = hum(tape(rate, seconds), rate, cyclic(49, seconds), [0.1, 0.07, 0.05, 0.03])
  for (let line = 0; line < LINES; line++) {
    const time = line * LINE_SECONDS
    strike(out, rate, time, 0.5, [[74, 0.03, 1], [143, 0.018, 0.7]], true)
    for (let hammer = 0; hammer < HAMMERS; hammer++) strike(out, rate, time + rng() * 0.03, between(rng, 0.1, 0.34), [[between(rng, 640, 980), 0.006, 1], [between(rng, 2100, 3900), 0.003, 0.9]], true)
    puff(out, rate, rng, time + 0.036, 0.03, 0.3, 2700, 0.8, true)
  }
  return finishLoop(saturate(out, 2.2), rate, 0.8)
}

export const keypunch: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = KEYS * KEY_SECONDS
  const out = hum(tape(rate, seconds), rate, cyclic(100, seconds), [0.02, 0.014])
  for (let key = 0; key < KEYS; key++) {
    if (key % 5 === 3) continue
    const time = key * KEY_SECONDS + rng() * 0.02
    strike(out, rate, time, between(rng, 0.5, 0.8), [[210, 0.02, 1], [870, 0.01, 0.8], [2600, 0.006, 0.6]], true)
    strike(out, rate, time + 0.034, 0.35, [[330, 0.014, 1], [1700, 0.006, 0.7]], true)
  }
  return finishLoop(out, rate, 0.7)
}

type Source = Listener & { rate: number }

export class ProcessSounds {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private readonly loops = new Map<LoopName, LoopHandle>()

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update(run: RunView | null, players: readonly Pick<PlayerView, 'floor' | 'x' | 'z' | 'hold'>[], listener: Listener, replica: Replica | null) {
    const isInside = listener.floor === REPLICA_FLOOR
    const running = isInside ? run?.processes.filter(({ speed, strike: grip }) => speed > 0 || grip > 0).map(({ x, z, speed }) => ({ floor: REPLICA_FLOOR, x, z, rate: 0.8 + speed * 0.05 })) : []
    const typing = isInside ? players.filter(({ floor, hold }) => floor === REPLICA_FLOOR && hold?.kind === 'card').map(({ floor, x, z }) => ({ floor, x, z, rate: 1 })) : []
    this.follow('hammering', running ?? [], listener, replica)
    this.follow('keypunch', typing, listener, replica)
  }

  end() {
    for (const name of this.loops.keys()) this.silence(name)
  }

  private follow(name: LoopName, sources: readonly Source[], listener: Listener, replica: Replica | null) {
    const [nearest] = [...sources].sort((a, b) => distance(a, listener) - distance(b, listener))
    if (!nearest) return this.silence(name)
    const { x, y, z } = spotAbove(nearest, HEIGHT)
    const loop = this.loops.get(name) ?? this.engine.loop(name, { x, y, z })
    this.loops.set(name, loop)
    loop.move(x, y, z)
    loop.rate(nearest.rate)
    loop.occlude(replica?.clear(listener, nearest) ? 0 : BLOCKED)
  }

  private silence(name: LoopName) {
    this.loops.get(name)?.stop(0.03)
    this.loops.delete(name)
  }
}

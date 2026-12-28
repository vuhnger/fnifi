import { between, createRng } from '../common/rng.ts'
import { GALLOP } from '../game/rules.ts'

export function gallopStart(night: number, elapsed: number) {
  const rng = createRng(Math.round(elapsed * 1000))
  return night >= GALLOP.fromNight && rng() < GALLOP.chance ? elapsed + between(rng, ...GALLOP.after) : Infinity
}

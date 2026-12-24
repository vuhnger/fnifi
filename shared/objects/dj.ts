import { clamp } from '../common/math.ts'
import { BOOTH_DESK } from '../map/pub.ts'
import { between, createRng } from '../common/rng.ts'

export const DJ = { floor: -1, x: 117.86, z: (BOOTH_DESK.z0 + BOOTH_DESK.z1) / 2, yaw: -Math.PI / 2 }
export const BEAT_SECONDS = 60 / 124

const CYCLE = 21
const LONGEST = 3.4
const ONSET = 0.08

export function tweakAt(elapsed: number) {
  const cycle = Math.floor(elapsed / CYCLE)
  const rng = createRng(cycle + 1)
  const length = between(rng, 1.4, LONGEST)
  const since = elapsed - cycle * CYCLE - between(rng, 5, CYCLE - LONGEST)
  return clamp(Math.min(since, length - since) / ONSET, 0, 1)
}

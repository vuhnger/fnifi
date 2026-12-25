import { clamp } from '../../../shared/common/math.ts'
import { between, createRng, pick } from '../../../shared/common/rng.ts'
import { finish, ramp, type Recipe, strike, tape } from '../engine/dsp.ts'
import { hugeHall } from '../monster/throats.ts'

const SCALE = [0, 3, 5, 7, 8, 12]
const LEAPS = [-2, -1, -1, 1, 2]
const NOTES = 13

export const musicBox: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const base = between(rng, 560, 660)
  const out = tape(rate, 5.4)
  let time = 0.01
  let place = SCALE.length - 1
  for (let note = 0; note < NOTES; note++) {
    place = clamp(place + pick(rng, LEAPS), 0, SCALE.length - 1)
    const flat = 1 - 0.07 * ramp(note, 7, NOTES)
    const pitch = base * 2 ** (SCALE[place] / 12) * flat * between(rng, 0.994, 1.006)
    strike(out, rate, time, between(rng, 0.6, 1), [[pitch, 0.24, 1], [pitch * 1.004, 0.2, 0.7], [pitch * 2.76, 0.07, 0.4], [pitch * 5.4, 0.02, 0.25]])
    strike(out, rate, time + 0.03, 0.12, [[1900, 0.004, 1]])
    time += 0.24 + 0.36 * ramp(note, 5, NOTES - 1) ** 2
  }
  return finish(hugeHall(out, rate), rate, 0.75)
}

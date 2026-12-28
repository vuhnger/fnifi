import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, filter, finish, hum, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from '../engine/dsp.ts'
import { friction, room, smallHall } from '../engine/materials.ts'

const SQUEAL = [0.5, 0.34, 0.2, 0.1]

export const chalk: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.42)
  const board = between(rng, 210, 260)
  strike(out, rate, 0.002, 1, [[board, 0.024, 1], [board * 3.1, 0.012, 0.8], [board * 8.4, 0.006, 0.7]])
  puff(out, rate, rng, 0.002, 0.006, 1.6, 4200, 1.1)
  const seconds = between(rng, 0.09, 0.24)
  const drawn = friction(rate, rng, seconds, 260, 620, [[2900, 5, 1], [4300, 7, 0.7], [board * 3, 6, 0.6]])
  mix(out, shape(drawn, rate, (t) => swell(t, 0, 0.02, seconds)), 0.85, Math.round(0.012 * rate))
  return finish(echo(out, rate, room), rate, 0.8)
}

export const chalkScreech: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 1.35
  const out = tape(rate, seconds)
  const slip = wander(rng, seconds, 9)
  const pitch = (t: number) => 2350 + 900 * ramp(t, 0, 0.9) + 260 * slip(t) + 90 * Math.sin(t * 190)
  hum(out, rate, pitch, SQUEAL, 0.7)
  hum(out, rate, (t) => pitch(t) * 1.045, SQUEAL, 0.45)
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', pitch, { q: 5 }), 0.8)
  shape(out, rate, (t) => ramp(t, 0, 0.012) * (0.62 + 0.38 * Math.sin(t * 74 + slip(t) * 5)) * (1 - ramp(t, seconds - 0.16, seconds - 0.01)))
  strike(out, rate, 0.002, 1.4, [[240, 0.03, 1], [760, 0.016, 0.8]])
  return finish(echo(saturate(out, 1.8), rate, smallHall), rate, 0.9)
}

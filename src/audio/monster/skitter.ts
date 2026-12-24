import { between, createRng } from '../../../shared/common/rng.ts'
import { echo, finish, mix, puff, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise, filter } from '../engine/dsp.ts'
import { corridor } from '../engine/materials.ts'

export const skitter: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.45, 0.6)
  const out = tape(rate, seconds + 0.25)
  let time = 0.004
  while (time < seconds) {
    const force = between(rng, 0.45, 1)
    const palm = between(rng, 210, 330)
    strike(out, rate, time, force, [[palm, 0.018, 1], [palm * 2.7, 0.009, 0.7], [between(rng, 90, 125), 0.03, 0.8]])
    puff(out, rate, rng, time, 0.016, force * 1.3, between(rng, 900, 1500), 0.8)
    for (let nail = 0; nail < 3; nail++) strike(out, rate, time + between(rng, 0.004, 0.022), force * 0.5, [[between(rng, 2600, 4300), 0.004, 1]])
    time += between(rng, 0.03, 0.075)
  }
  return finish(echo(saturate(out, 1.5), rate, corridor), rate, 0.9)
}

export const jointCrack: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = between(rng, 0.35, 0.5)
  const out = tape(rate, seconds + 0.25)
  const cracks = 3 + Math.floor(rng() * 4)
  for (let crack = 0; crack < cracks; crack++) {
    const time = 0.01 + (crack / cracks) ** 1.4 * seconds
    const force = between(rng, 0.4, 1)
    strike(out, rate, time, force, [[between(rng, 480, 760), 0.011, 1], [between(rng, 1250, 1900), 0.006, 0.9], [between(rng, 150, 210), 0.02, 0.6]])
    puff(out, rate, rng, time, 0.007, force, 3100, 0.9)
  }
  const strain = wander(rng, seconds, 40)
  const tendon = shape(whiteNoise(rate, seconds, rng), rate, (t) => swell(t, 0, seconds * 0.6, seconds) * Math.max(0, strain(t)))
  mix(out, filter(tendon, rate, 'band', 820, { q: 5 }), 0.9)
  return finish(echo(out, rate, corridor), rate, 0.85)
}

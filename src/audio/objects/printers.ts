import { between, createRng } from '../../../shared/common/rng.ts'
import { bow, echo, filter, finish, finishLoop, mix, ramp, type Recipe, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import { smallHall } from '../engine/materials.ts'

function stepperMove(rate: number, frequency: number, length: number) {
  const stepper = bow(tape(rate, length), rate, (t) => frequency * (0.6 + 0.4 * ramp(t, 0, 0.05)), 0.4)
  filter(stepper, rate, 'band', frequency * 4.3, { q: 1.1 })
  return shape(stepper, rate, (t) => swell(t, 0, 0.012, length) ** 0.25)
}

export const printing: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const moves = [262, 392, 262, 392, 262, 392, 330, 466, 220, 494, 294].map((frequency, index) => ({ frequency, length: index < 6 ? 0.16 : between(rng, 0.2, 0.46) }))
  const seconds = moves.reduce((sum, { length }) => sum + length, 0)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 1150, { q: 0.7, loop: true })
  shape(out, rate, () => 0.16)
  let time = 0
  for (const { frequency, length } of moves) {
    mix(out, stepperMove(rate, frequency, length), 0.7, Math.round(time * rate))
    time += length
  }
  return finishLoop(out, rate, 0.6)
}

export const printer: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 5
  const out = tape(rate, seconds)
  strike(out, rate, 0.01, 0.9, [[180, 0.04, 1], [920, 0.02, 0.8], [2300, 0.012, 0.6]])
  let time = 0.22
  for (const frequency of [212, 317, 317, 424, 168, 503, 283]) {
    const length = between(rng, 0.16, 0.42)
    mix(out, stepperMove(rate, frequency, length), 0.8, Math.round(time * rate))
    strike(out, rate, time + length, 0.4, [[260, 0.025, 1], [1370, 0.015, 0.7], [3100, 0.008, 0.5]])
    time += length + between(rng, 0.03, 0.14)
  }
  const fan = shape(whiteNoise(rate, seconds, rng), rate, (t) => ramp(t, 0.3, 1.8) * (1 - ramp(t, 4.2, 4.95)))
  mix(out, filter(fan, rate, 'band', (t) => 380 + 600 * ramp(t, 0.3, 2), { q: 0.8 }), 0.3)
  for (let sheet = 0; sheet < 3; sheet++) {
    const slide = shape(whiteNoise(rate, 0.32, rng), rate, (t) => swell(t, 0, 0.12, 0.32))
    mix(out, filter(slide, rate, 'band', (t) => 1800 + t * 5200, { q: 0.9 }), 0.7, Math.round(rate * (3.05 + sheet * 0.5)))
    strike(out, rate, 3.36 + sheet * 0.5, 0.4, [[150, 0.04, 1], [610, 0.02, 0.7]])
  }
  return finish(echo(out, rate, smallHall), rate, 0.75)
}

import { between, createRng } from '../../../shared/common/rng.ts'
import { TAU } from '../../../shared/common/math.ts'
import { bow, echo, filter, finish, hum, mix, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import { smallHall } from '../engine/materials.ts'

export const depositMotor: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 2.7
  const speed = (t: number) => 0.25 + ramp(t, 0.05, 0.4) * 0.75 - ramp(t, 2.2, 2.65) * 0.7
  const drive = (t: number) => ramp(t, 0.03, 0.25) * (1 - ramp(t, 2.25, 2.68))
  const motor = hum(tape(rate, seconds), rate, (t) => 118 * speed(t) * (1 + Math.sin(t * 37) * 0.008), [0.5, 0.35, 0.42, 0.18, 0.2, 0.1, 0.12])
  const out = shape(saturate(motor, 2), rate, (t) => drive(t) * (0.38 + 0.08 * Math.sin(t * 74)))
  const belt = shape(whiteNoise(rate, seconds, rng), rate, (t) => drive(t) * (0.6 + 0.4 * Math.sin(TAU * 13 * t) ** 2))
  mix(out, filter(belt, rate, 'band', (t) => 700 + speed(t) * 900, { q: 1 }), 0.4)
  strike(out, rate, 0.02, 0.6, [[104, 0.05, 1], [830, 0.02, 0.6], [2200, 0.01, 0.4]])
  for (let bump = 0; bump < 9; bump++) strike(out, rate, 0.4 + bump * 0.13 + rng() * 0.04, between(rng, 0.1, 0.24), [[1480, 0.05, 1], [3430, 0.03, 0.7], [310, 0.02, 1]])
  for (let crack = 0; crack < 30; crack++) puff(out, rate, rng, 1.66 + rng() ** 1.6 * 0.4, 0.012, between(rng, 0.2, 1), between(rng, 1200, 5200), 1.4)
  strike(out, rate, 1.66, 1, [[82, 0.07, 1], [270, 0.04, 0.6]])
  return finish(echo(out, rate, smallHall), rate, 0.8)
}

export const depositBeep: Recipe = (rate) => {
  const out = tape(rate, 0.62)
  const tone = (time: number, frequency: number, seconds: number) => {
    const note = hum(tape(rate, seconds), rate, frequency, [1, 0.1, 0.42, 0.06, 0.2])
    mix(out, shape(note, rate, (t) => Math.min(1, t / 0.004, (seconds - t) / 0.012) * Math.exp(-t * 3)), 0.7, Math.round(time * rate))
  }
  tone(0.005, 1245, 0.1)
  tone(0.13, 1661, 0.2)
  const speaker = filter(filter(saturate(out, 2.2), rate, 'high', 700), rate, 'low', 3900, { q: 1.6 })
  return finish(echo(speaker, rate, smallHall), rate, 0.6)
}

export const receipt: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2)
  for (let line = 0; line < 6; line++) {
    const length = between(rng, 0.055, 0.1)
    const buzz = bow(tape(rate, length), rate, () => 410 + line * 3, 0.6)
    mix(buzz, whiteNoise(rate, length, rng), 0.5)
    mix(out, shape(filter(buzz, rate, 'band', 2300, { q: 1.2 }), rate, (t) => swell(t, 0, 0.004, length) ** 0.4), 0.7, Math.round(rate * (0.01 + line * 0.125)))
  }
  const tear = shape(whiteNoise(rate, 0.2, rng), rate, (t) => (t / 0.2) ** 1.5 * (0.6 + 0.4 * Math.sin(t * 1900)))
  mix(out, filter(tear, rate, 'high', 2400), 0.7, Math.round(rate * 0.88))
  for (const time of [1.18, 1.27, 1.33, 1.37, 1.4, 1.42]) {
    const coin = between(rng, 3100, 3400)
    strike(out, rate, time, between(rng, 0.25, 0.5), [[coin, 0.09, 1], [coin * 1.62, 0.07, 0.8], [coin * 2.41, 0.04, 0.5]])
  }
  return finish(echo(out, rate, smallHall), rate, 0.7)
}

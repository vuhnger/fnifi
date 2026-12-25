import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { bow, cyclic, drift, echo, filter, finish, finishLoop, hum, mix, type Mode, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, whiteNoise } from '../engine/dsp.ts'
import { TAU } from '../../../shared/common/math.ts'

const hall = [[0.019, 0.2], [0.041, 0.15], [0.073, 0.1]] as const

function ratchet(out: Float32Array, rate: number, rng: Rng, ticks: number, force: number, modes: readonly Mode[], turns: number) {
  const seconds = out.length / rate
  for (let tick = 0; tick < ticks; tick++) {
    const time = ((tick + between(rng, -0.035, 0.035) + 0.5) / ticks) * seconds
    const pawl = [1, 0.62, 0.84][tick % 3]
    const wheel = 0.82 + 0.18 * Math.sin((TAU * turns * tick) / ticks)
    strike(out, rate, time, force * pawl * wheel * between(rng, 0.85, 1.1), modes, true)
  }
}

export const freewheel: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 680, { q: 0.9, loop: true })
  const roughness = drift(rng, seconds, 5)
  shape(out, rate, (t) => 0.035 + roughness(t) * 0.015)
  ratchet(out, rate, rng, 51, 0.7, [[2850, 0.006, 1], [4350, 0.004, 0.9], [6900, 0.003, 0.6], [910, 0.012, 0.35]], 3)
  return finishLoop(out, rate, 0.75)
}

export const robot: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4
  const wobble = drift(rng, seconds, 2)
  const motor = cyclic(196, seconds)
  const out = hum(tape(rate, seconds), rate, (t) => motor * (1 + wobble(t) * 0.012), [0.05, 0.035, 0.03, 0.012, 0.02, 0.006], 1)
  const suction = filter(whiteNoise(rate, seconds, rng), rate, 'band', (t) => 1150 + wobble(t) * 160, { q: 0.8, loop: true })
  mix(out, suction, 0.11)
  ratchet(out, rate, rng, 66, 0.42, [[2700, 0.007, 1], [4050, 0.004, 0.7], [840, 0.014, 0.45]], 4)
  return finishLoop(out, rate, 0.7)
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
  return finishLoop(echo(out, rate, hall, true), rate, 0.7)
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
  return finish(echo(out, rate, hall), rate, 0.75)
}

export const phone: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 3)
  const gongs: Mode[][] = [1065, 1322].map((base) => [[base, 0.36, 1], [base * 1.004, 0.3, 0.6], [base * 2.72, 0.2, 0.7], [base * 4.9, 0.09, 0.4], [base * 0.49, 0.1, 0.3]])
  for (let hit = 0; hit < 46; hit++) {
    const time = 0.005 + hit / 40 + between(rng, 0, 0.003)
    strike(out, rate, time, between(rng, 0.45, 0.62), gongs[hit % 2])
    strike(out, rate, time, 0.3, [[340, 0.012, 1], [1900, 0.004, 0.6]])
  }
  return finish(saturate(echo(out, rate, hall), 1.3), rate, 0.8)
}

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
  return finish(echo(out, rate, hall), rate, 0.8)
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
  return finish(echo(speaker, rate, hall), rate, 0.6)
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
  return finish(echo(out, rate, hall), rate, 0.7)
}

export const breaker: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.5)
  strike(out, rate, 0.004, 0.4, [[720, 0.02, 1], [1630, 0.012, 0.7]])
  strike(out, rate, 0.09, 1.5, [[52, 0.12, 1], [97, 0.09, 0.9], [243, 0.06, 0.7], [611, 0.07, 0.5], [1370, 0.04, 0.4], [2650, 0.02, 0.3]])
  puff(out, rate, rng, 0.09, 0.04, 2, 1300, 0.6)
  const arc = hum(tape(rate, 0.2), rate, 100, [1, 0.8, 0.9, 0.7, 0.8, 0.6, 0.7, 0.5, 0.6, 0.5])
  mix(arc, whiteNoise(rate, 0.2, rng), 1.2)
  mix(out, filter(shape(arc, rate, (t) => Math.exp(-t * 18)), rate, 'high', 900), 0.35, Math.round(rate * 0.1))
  strike(out, rate, 0.15, 0.3, [[243, 0.05, 1], [1370, 0.03, 0.5]])
  return finish(saturate(echo(out, rate, hall), 1.7), rate, 0.95)
}

const mains = [0.5, 1, 0.35, 0.7, 0.2, 0.45, 0.15, 0.3, 0.1, 0.2] as const

export const powerDown: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4.6
  const fall = (t: number) => Math.exp(-t * 0.85)
  const out = hum(tape(rate, seconds), rate, (t) => 12 + 88 * fall(t), mains, 0.5)
  hum(out, rate, (t) => 20 + 460 * fall(t * 1.15), [0.25, 0.1, 0.06])
  shape(out, rate, (t) => Math.min(1, t / 0.01) * (1 - ramp(t, 0.2, seconds)) ** 1.5)
  const air = shape(whiteNoise(rate, seconds, rng), rate, (t) => Math.min(1, t / 0.01) * fall(t * 1.4))
  mix(out, filter(air, rate, 'low', (t) => 90 + 1700 * fall(t * 1.3)), 0.7)
  strike(out, rate, 0.003, 1.3, [[41, 0.22, 1], [63, 0.17, 0.8], [130, 0.08, 0.5]])
  for (let tick = 0; tick < 9; tick++) strike(out, rate, 0.5 + rng() * 3.4, between(rng, 0.03, 0.1), [[between(rng, 2800, 4300), 0.02, 1], [between(rng, 5200, 7600), 0.012, 0.7]])
  return finish(saturate(echo(out, rate, hall), 1.5), rate, 0.9)
}

export const powerUp: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.4
  const rise = (t: number) => 1 - Math.exp(-t * 2.4)
  const out = hum(tape(rate, seconds), rate, (t) => 18 + 82 * rise(t), mains, 0.4)
  hum(out, rate, (t) => 60 + 330 * rise(t), [0.16, 0.06, 0.04])
  shape(out, rate, (t) => ramp(t, 0, 0.5) * (1 - ramp(t, 1.8, seconds)))
  strike(out, rate, 0.003, 1.2, [[55, 0.14, 1], [102, 0.09, 0.8], [260, 0.05, 0.6], [1370, 0.03, 0.3]])
  for (let tube = 0; tube < 14; tube++) {
    const time = 0.35 + rng() ** 1.4 * 2
    const length = between(rng, 0.03, 0.09)
    strike(out, rate, time, between(rng, 0.12, 0.3), [[between(rng, 2500, 3600), 0.03, 1], [between(rng, 4900, 7000), 0.02, 0.7]])
    const flash = hum(tape(rate, length), rate, 100, [0.2, 0.6, 0.3, 0.8, 0.3, 0.8, 0.2, 0.7, 0.2, 0.6])
    mix(out, shape(flash, rate, (t) => swell(t, 0, 0.004, length)), 0.09, Math.round(time * rate))
  }
  return finish(echo(out, rate, hall), rate, 0.85)
}

export const lampBuzz: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4
  const flutter = drift(rng, seconds, 9)
  const out = hum(tape(rate, seconds), rate, 100, [0.5, 0.2, 0.25, 0.34, 0.16, 0.3, 0.12, 0.26, 0.1, 0.22, 0.08, 0.2, 0.07, 0.16, 0.05, 0.13])
  const gas = shape(whiteNoise(rate, seconds, rng), rate, (t) => Math.sin(TAU * 50 * t) ** 8)
  mix(out, filter(gas, rate, 'high', 2600, { loop: true }), 0.35)
  shape(out, rate, (t) => 0.75 + flutter(t) * 0.35)
  return finishLoop(filter(out, rate, 'high', 260, { loop: true }), rate, 0.6)
}

export const hvac: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 8
  const surge = drift(rng, seconds, 1)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 150 + surge(t) * 45, { loop: true })
  filter(out, rate, 'low', 260, { loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', 430, { q: 1.3, loop: true }), 0.06)
  const duct = tape(rate, seconds)
  for (const [frequency, gain] of [[48.5, 0.05], [49.25, 0.04], [97.5, 0.028], [146.25, 0.012]]) hum(duct, rate, cyclic(frequency, seconds), [1, 0.2], gain)
  mix(out, duct)
  shape(out, rate, (t) => 1 + surge(t) * 0.25)
  return finishLoop(out, rate, 0.75)
}

export const bubbling: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 7
  const surge = drift(rng, seconds, 5)
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'low', (t) => 260 + surge(t) * 90, { loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', 1900, { q: 0.8, loop: true }), 0.09)
  hum(out, rate, cyclic(98, seconds), [0.05, 0.04, 0.02])
  for (let bubble = 0; bubble < 420; bubble++) {
    const size = rng()
    strike(out, rate, rng() * seconds, between(rng, 0.05, 0.3) * (0.4 + size), [[1500 - size * 1230, 0.012 + size * 0.05, 1]], true)
  }
  return finishLoop(out, rate, 0.7)
}

export const projector: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3
  const out = filter(whiteNoise(rate, seconds, rng), rate, 'band', 950, { q: 0.6, loop: true })
  mix(out, filter(whiteNoise(rate, seconds, rng), rate, 'band', 2700, { q: 1.4, loop: true }), 0.35)
  const beat = drift(rng, seconds, 4)
  shape(out, rate, (t) => 0.45 + beat(t) * 0.05)
  hum(out, rate, cyclic(183, seconds), [0.09, 0.05, 0.07, 0.02, 0.02])
  hum(out, rate, cyclic(3910, seconds), [0.012])
  return finishLoop(out, rate, 0.6)
}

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
  return finish(echo(out, rate, hall), rate, 0.75)
}

export const coffee: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 4.2
  const run = (t: number) => ramp(t, 0.02, 0.18) * (1 - ramp(t, 3, 3.6))
  const speed = (t: number) => 0.3 + 0.7 * run(t)
  const strain = drift(rng, seconds, 11)
  const motor = hum(tape(rate, seconds), rate, (t) => 143 * speed(t) * (1 + strain(t) * 0.03), [0.6, 0.5, 0.3, 0.45, 0.2, 0.3, 0.15, 0.2])
  const out = shape(saturate(motor, 3), rate, (t) => run(t) * 0.3)
  const burr = shape(whiteNoise(rate, seconds, rng), rate, (t) => run(t) * (0.7 + strain(t) * 0.5))
  mix(out, filter(burr, rate, 'band', (t) => 1500 + 900 * speed(t), { q: 0.7 }), 0.55)
  for (let bean = 0; bean < 120; bean++) {
    const time = 0.12 + rng() * 3
    strike(out, rate, time, between(rng, 0.1, 0.5) * run(time), [[between(rng, 700, 1500), 0.008, 1], [between(rng, 2500, 5200), 0.004, 0.9]])
  }
  for (const drip of [3.66, 3.9]) strike(out, rate, drip, 0.12, [[870, 0.02, 1], [1310, 0.014, 0.6]])
  return finish(saturate(echo(out, rate, hall), 1.4), rate, 0.85)
}

export const liftDing: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.6)
  const chime: Mode[] = [[784, 0.55, 1], [786.4, 0.5, 0.5], [1569, 0.28, 0.35], [2163, 0.2, 0.4], [4240, 0.09, 0.25]]
  strike(out, rate, 0.004, 0.8, chime)
  puff(out, rate, rng, 0.004, 0.008, 0.4, 2600)
  strike(out, rate, 0.52, 0.55, chime.map(([frequency, decay, gain]): Mode => [frequency * 0.79, decay, gain]))
  return finish(echo(filter(out, rate, 'low', 4200), rate, hall), rate, 0.65)
}

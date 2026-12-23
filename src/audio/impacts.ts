import { between, createRng, type Rng } from '../../shared/rng.ts'
import { echo, filter, finish, mix, type Mode, puff, ramp, type Recipe, saturate, shape, strike, swell, tape, wander, whiteNoise } from './dsp.ts'

const corridor = [[0.017, 0.2], [0.031, 0.15], [0.053, 0.11], [0.087, 0.07]] as const

function glassModes(rng: Rng, base: number, ring: number): Mode[] {
  return [1, 2.32, 3.1, 4.25, 5.4, 6.63].flatMap((ratio, index): Mode[] => {
    const frequency = base * ratio * between(rng, 0.985, 1.015)
    const decay = ring / (1 + index * 0.7)
    const gain = [1, 0.75, 0.3, 0.45, 0.2, 0.2][index]
    return [[frequency, decay, gain], [frequency * 1.0035, decay * 0.8, gain * 0.6]]
  })
}

export const footstep: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.42)
  const toe = between(rng, 0.075, 0.115)
  const body = between(rng, 105, 150)
  strike(out, rate, 0.002, 0.8, [[body, 0.028, 1], [body * 1.9, 0.016, 0.6], [body * 4.3, 0.008, 0.35]])
  puff(out, rate, rng, 0.002, 0.012, 3, between(rng, 2300, 3300), 0.8)
  puff(out, rate, rng, 0.004, 0.05, 1.3, between(rng, 620, 900), 1.1)
  strike(out, rate, toe, 0.3, [[body * 1.35, 0.018, 1], [body * 3.1, 0.009, 0.5]])
  puff(out, rate, rng, toe, 0.035, 0.7, between(rng, 1300, 1900), 0.8)
  const scuff = shape(whiteNoise(rate, 0.16, rng), rate, (t) => swell(t, 0, 0.05, 0.16) * (0.5 + 0.5 * Math.sin(t * 900)))
  mix(out, filter(scuff, rate, 'band', 4300, { q: 0.8 }), 0.09, Math.round(rate * (toe + 0.01)))
  for (let grit = 0; grit < 7; grit++) puff(out, rate, rng, between(rng, 0.01, toe + 0.08), 0.004, between(rng, 0.1, 0.4), between(rng, 3500, 7000), 2)
  return finish(echo(out, rate, corridor), rate)
}

export const monsterStep: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.5)
  strike(out, rate, 0.003, 1.5, [[46, 0.13, 1], [71, 0.1, 0.8], [118, 0.06, 0.6], [236, 0.03, 0.3]])
  puff(out, rate, rng, 0.003, 0.09, 1.7, 420, 0.8)
  puff(out, rate, rng, 0.003, 0.014, 1.1, 1700, 0.9)
  const start = between(rng, 0.34, 0.46)
  const length = between(rng, 0.5, 0.72)
  const grip = wander(rng, length, 34)
  const slide = shape(whiteNoise(rate, length, rng), rate, (t) => swell(t, 0, length * 0.3, length) * Math.max(0.04, grip(t) * 0.9 + 0.25))
  const leather = filter(slide.slice(), rate, 'band', (t) => 520 + t * 700 + grip(t) * 160, { q: 1.6 })
  mix(out, leather, 1.25, Math.round(start * rate))
  mix(out, filter(slide, rate, 'band', 3100, { q: 0.7 }), 0.2, Math.round(start * rate))
  strike(out, rate, start + length, 0.35, [[88, 0.05, 1], [210, 0.03, 0.6]])
  puff(out, rate, rng, start + length, 0.03, 0.5, 900)
  return finish(saturate(echo(out, rate, corridor), 1.5), rate, 0.95)
}

export const clink: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 1.3)
  const bottles = [between(rng, 1450, 1900), between(rng, 1950, 2500)].map((base) => glassModes(rng, base, 0.17))
  let time = 0.002
  let force = 1
  for (let hit = 0; hit < 4; hit++) {
    for (const modes of bottles) strike(out, rate, time, force * between(rng, 0.6, 1), modes)
    puff(out, rate, rng, time, 0.006, force * 0.8, 5200, 0.8)
    time += between(rng, 0.045, 0.13) * (1 - hit * 0.18)
    force *= between(rng, 0.28, 0.6)
  }
  return finish(echo(out, rate, corridor), rate, 0.8)
}

export const crinkle: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.75)
  for (let fold = 0; fold < 95; fold++) {
    const time = 0.005 + rng() ** 1.8 * 0.55
    const force = rng() ** 3 * (1 - time) + 0.04
    strike(out, rate, time, force, [[between(rng, 850, 1700), 0.012, 0.8], [between(rng, 2300, 4200), 0.006, 1], [between(rng, 4800, 9000), 0.003, 0.9]])
  }
  const skin = shape(whiteNoise(rate, 0.5, rng), rate, (t) => Math.exp(-t * 9) * 0.5)
  mix(out, filter(skin, rate, 'band', 3600, { q: 0.8 }), 0.35)
  strike(out, rate, 0.004, 0.6, [[640, 0.05, 1], [1130, 0.035, 0.7], [1910, 0.025, 0.6]])
  return finish(echo(out, rate, corridor), rate, 0.75)
}

export const pickup: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 0.7)
  const cloth = shape(whiteNoise(rate, 0.42, rng), rate, (t) => swell(t, 0, 0.05, 0.16) * 0.7 + swell(t, 0.15, 0.22, 0.42))
  mix(out, filter(cloth, rate, 'band', (t) => 1500 + Math.sin(t * 21) * 700, { q: 0.7 }), 0.7)
  strike(out, rate, 0.2, 0.5, [[130, 0.04, 1], [260, 0.02, 0.5]])
  strike(out, rate, 0.05, 0.16, glassModes(rng, between(rng, 1700, 2100), 0.07))
  strike(out, rate, 0.23, 0.26, glassModes(rng, between(rng, 1500, 2300), 0.1))
  return finish(out, rate, 0.7)
}

export const smash: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 2.1)
  strike(out, rate, 0.002, 1.3, [[96, 0.05, 1], [190, 0.03, 0.7]])
  strike(out, rate, 0.002, 0.9, glassModes(rng, 1650, 0.05))
  puff(out, rate, rng, 0.002, 0.16, 3.2, 4200, 0.5)
  puff(out, rate, rng, 0.002, 0.05, 2, 1500, 0.7)
  for (let shard = 0; shard < 110; shard++) {
    const time = 0.008 - Math.log(1 - rng() * 0.985) * 0.24
    const force = between(rng, 0.08, 0.5) * Math.exp(-time * 2.4)
    const base = between(rng, 2300, 7200)
    const ring = between(rng, 0.012, 0.075)
    strike(out, rate, time, force, [[base, ring, 1], [base * 1.51, ring * 0.7, 0.7], [base * 2.27, ring * 0.5, 0.4]])
  }
  return finish(saturate(echo(out, rate, corridor), 1.6), rate, 0.95)
}

export const roll: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const seconds = 3.4
  const out = tape(rate, seconds)
  const bottle = glassModes(rng, between(rng, 1150, 1500), 0.05)
  const speedAt = (t: number) => 8.2 * (1 - t / (seconds - 0.3)) ** 0.7
  let time = 0.02
  while (time < seconds - 0.45) {
    const speed = Math.max(1.4, speedAt(time))
    const force = 0.12 + speed * 0.05
    strike(out, rate, time, force * between(rng, 0.7, 1), bottle)
    strike(out, rate, time, force, [[310, 0.02, 1], [560, 0.012, 0.6]])
    strike(out, rate, time + 0.42 / speed, force * between(rng, 0.2, 0.5), bottle)
    time += 1 / speed
  }
  const texture = wander(rng, seconds, 60)
  const rumble = shape(whiteNoise(rate, seconds, rng), rate, (t) => (1 - ramp(t, 0.4, seconds - 0.4)) * ramp(t, 0, 0.05) * (0.6 + texture(t) * 0.4))
  mix(out, filter(rumble.slice(), rate, 'band', (t) => 520 + speedAt(Math.min(t, seconds - 0.4)) * 60, { q: 2.4 }), 0.9)
  mix(out, filter(rumble, rate, 'band', 2900, { q: 4 }), 0.35)
  return finish(echo(out, rate, corridor), rate, 0.75)
}

export const pipeKnock: Recipe = (rate, seed) => {
  const rng = createRng(seed)
  const out = tape(rate, 3)
  const base = between(rng, 210, 290)
  const pipe: Mode[] = [[base, 0.32, 1], [base * 2.41, 0.26, 0.8], [base * 4.6, 0.15, 0.6], [base * 7.4, 0.08, 0.35], [base * 1.007, 0.4, 0.7]]
  const knocks = 2 + Math.floor(rng() * 4)
  let time = 0.01
  for (let knock = 0; knock < knocks; knock++) {
    strike(out, rate, time, between(rng, 0.5, 1), pipe)
    puff(out, rate, rng, time, 0.012, 0.6, 1400)
    time += between(rng, 0.17, 0.46)
  }
  return finish(filter(echo(out, rate, corridor), rate, 'low', 2100), rate, 0.8)
}

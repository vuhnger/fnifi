import { between, type Rng } from '../../../shared/common/rng.ts'
import { TAU } from '../../../shared/common/math.ts'
import { filter, mix, type Mode, strike, tape, wander } from './dsp.ts'

export const corridor = [[0.017, 0.2], [0.031, 0.15], [0.053, 0.11], [0.087, 0.07]] as const
export const room = [[0.021, 0.18], [0.043, 0.14], [0.077, 0.1]] as const
export const smallHall = [[0.019, 0.2], [0.041, 0.15], [0.073, 0.1]] as const
export const hall = [[0.023, 0.22], [0.047, 0.18], [0.079, 0.14], [0.131, 0.1], [0.193, 0.07]] as const

export function glassModes(rng: Rng, base: number, ring: number): Mode[] {
  return [1, 2.32, 3.1, 4.25, 5.4, 6.63].flatMap((ratio, index): Mode[] => {
    const frequency = base * ratio * between(rng, 0.985, 1.015)
    const decay = ring / (1 + index * 0.7)
    const gain = [1, 0.75, 0.3, 0.45, 0.2, 0.2][index]
    return [[frequency, decay, gain], [frequency * 1.0035, decay * 0.8, gain * 0.6]]
  })
}

export function friction(rate: number, rng: Rng, seconds: number, slow: number, fast: number, resonances: readonly Mode[]) {
  const pulses = tape(rate, seconds)
  const speed = wander(rng, seconds, 5)
  const grip = wander(rng, seconds, 13)
  let phase = 0
  for (let i = 0; i < pulses.length; i++) {
    const t = i / rate
    phase += (slow + (fast - slow) * (speed(t) * 0.5 + 0.5) ** 2) / rate
    if (phase < 1) continue
    phase -= 1 + (rng() - 0.5) * 0.24
    pulses[i] = Math.max(0, 0.35 + grip(t)) * between(rng, 0.55, 1)
  }
  const out = tape(rate, seconds)
  for (const [frequency, q, gain] of resonances) mix(out, filter(pulses.slice(), rate, 'band', (t) => frequency * (1 + speed(t) * 0.05), { q }), gain)
  return out
}

export const sheetMetal = (rng: Rng, base: number): Mode[] =>
  [1, 1.47, 2.09, 2.56, 3.39, 4.08, 5.23, 6.71, 8.4, 11.3].map((ratio, index) => [base * ratio * between(rng, 0.97, 1.03), 0.3 / (1 + index * 0.35), 1 / (1 + index * 0.22)])

export function strikeRatchet(out: Float32Array, rate: number, rng: Rng, ticks: number, force: number, modes: readonly Mode[], turns: number) {
  const seconds = out.length / rate
  for (let tick = 0; tick < ticks; tick++) {
    const time = ((tick + between(rng, -0.035, 0.035) + 0.5) / ticks) * seconds
    const pawl = [1, 0.62, 0.84][tick % 3]
    const wheel = 0.82 + 0.18 * Math.sin((TAU * turns * tick) / ticks)
    strike(out, rate, time, force * pawl * wheel * between(rng, 0.85, 1.1), modes, true)
  }
}

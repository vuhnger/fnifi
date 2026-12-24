import { describe, expect, test } from 'vitest'
import { renderRateOf } from '../src/audio/blend.ts'
import { filter } from '../src/audio/dsp.ts'
import { loopNames, oneShotNames, render, screamNames, variantCount } from '../src/audio/synth.ts'
import '../tools/recordings.ts'

const RATE = 8000

const peakOf = (samples: Float32Array) => samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)
const rmsOf = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)

describe('recipes', () => {
  test.each([...oneShotNames, ...loopNames])('%s renders clean, audible and repeatable samples', (name) => {
    for (let variant = 0; variant < variantCount(name); variant++) {
      const samples = render({ name, variant, rate: RATE })
      expect(samples.every(Number.isFinite)).toBe(true)
      expect(peakOf(samples)).toBeLessThanOrEqual(1)
      expect(peakOf(samples)).toBeGreaterThan(0.1)
      expect(rmsOf(samples)).toBeGreaterThan(0.01)
      expect(samples.length / RATE).toBeGreaterThan(0.2)
      expect(samples.length / RATE).toBeLessThan(20)
    }
    expect(render({ name, variant: 0, rate: RATE })).toEqual(render({ name, variant: 0, rate: RATE }))
  })

  test.each(oneShotNames)('%s starts and ends without a click', (name) => {
    const samples = render({ name, variant: 0, rate: RATE })
    expect(Math.abs(samples[0])).toBeLessThan(0.05)
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.02)
  })

  test.each(loopNames)('%s loops without a jump larger than its own texture', (name) => {
    const samples = render({ name, variant: 0, rate: RATE })
    const steps = samples.slice(1).map((value, index) => Math.abs(value - samples[index])).sort()
    const seam = Math.abs(samples[0] - samples[samples.length - 1])
    expect(seam).toBeLessThanOrEqual(steps[Math.floor(steps.length * 0.995)])
  })

  test('variants of the same sound differ', () => {
    for (const name of oneShotNames.filter((candidate) => variantCount(candidate) > 1)) expect(render({ name, variant: 0, rate: RATE })).not.toEqual(render({ name, variant: 1, rate: RATE }))
  })

  test.each([...screamNames, 'rage' as const])('%s tears at the rate that alarms people', (name) => {
    const rate = renderRateOf(name)
    const samples = render({ name, variant: 0, rate }).map(Math.abs)
    const slow = filter(samples.slice(), rate, 'low', 25)
    const tearing = filter(filter(samples.slice(), rate, 'high', 30), rate, 'low', 150)
    expect(rmsOf(tearing) / rmsOf(slow)).toBeGreaterThan(0.25)
  })

  test('all rendered sounds fit in the memory of a weak laptop', () => {
    const samples = [...oneShotNames, ...loopNames].reduce((sum, name) => sum + variantCount(name) * (render({ name, variant: 0, rate: RATE }).length / RATE) * renderRateOf(name), 0)
    expect(samples * 4).toBeLessThan(48e6)
  })

  test('the reverb response decays and differs between the ears', () => {
    const left = render({ name: 'impulse', variant: 0, rate: RATE })
    const third = Math.floor(left.length / 3)
    expect(rmsOf(left.slice(0, third))).toBeGreaterThan(rmsOf(left.slice(-third)) * 5)
    expect(left).not.toEqual(render({ name: 'impulse', variant: 1, rate: RATE }))
  })
})

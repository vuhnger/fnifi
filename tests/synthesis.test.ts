import { describe, expect, test } from 'vitest'
import { dullSounds, rateOf, RENDER_RATE } from '../src/audio/blend.ts'
import { filter } from '../src/audio/dsp.ts'
import { loopNames, oneShotNames, render, variantCount } from '../src/audio/synth.ts'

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

  test('all rendered sounds fit in the memory of a weak laptop', () => {
    const samples = [...oneShotNames, ...loopNames].reduce((sum, name) => sum + variantCount(name) * (render({ name, variant: 0, rate: RATE }).length / RATE) * rateOf(name), 0)
    expect(samples * 4).toBeLessThan(48e6)
  })

  test.each([...dullSounds])('%s loses nothing audible at half the rate', (name) => {
    const energyOf = (samples: Float32Array) => samples.reduce((sum, value) => sum + value * value, 0)
    const samples = render({ name, variant: 0, rate: RENDER_RATE })
    const lost = filter(filter(samples.slice(), RENDER_RATE, 'high', RENDER_RATE / 4), RENDER_RATE, 'high', RENDER_RATE / 4)
    expect(energyOf(lost) / energyOf(samples)).toBeLessThan(1e-3)
  })

  test('the reverb response decays and differs between the ears', () => {
    const left = render({ name: 'impulse', variant: 0, rate: RATE })
    const third = Math.floor(left.length / 3)
    expect(rmsOf(left.slice(0, third))).toBeGreaterThan(rmsOf(left.slice(-third)) * 5)
    expect(left).not.toEqual(render({ name: 'impulse', variant: 1, rate: RATE }))
  })
})

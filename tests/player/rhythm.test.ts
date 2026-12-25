import { describe, expect, it } from 'vitest'
import { Rhythm } from '../../src/audio/player/rhythm.ts'

const STEP = 0.005

function listen(seed: number, isChased: boolean) {
  const rhythm = new Rhythm(seed)
  const beats: { gap: number; force: number }[] = []
  let gap = 0
  for (let passed = 0; passed < 2000; passed += STEP) {
    gap += STEP
    const beat = rhythm.advance(STEP, isChased)
    if (!beat) continue
    beats.push({ gap, force: beat.force })
    gap = 0
  }
  return beats
}

const spread = (values: readonly number[]) => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length)
}

describe('the rhythm of the heart', () => {
  it('keeps the pace it is given over time', () => {
    for (const isChased of [false, true]) {
      const { length } = listen(3, isChased)
      expect(length).toBeGreaterThan(1940)
      expect(length).toBeLessThan(2060)
    }
  })

  it('is far less even in a chase than when he is only close', () => {
    const [calm, chased] = [listen(3, false), listen(3, true)]
    for (const trait of ['gap', 'force'] as const) expect(spread(chased.map((beat) => beat[trait]))).toBeGreaterThan(spread(calm.map((beat) => beat[trait])) * 3)
  })

  it('stumbles in a chase with a weak early beat and then a hard late one, but never at rest', () => {
    const beats = listen(3, true)
    const early = beats.flatMap(({ gap }, index) => (gap < 0.72 && beats[index + 1] ? [index] : []))
    expect(early.length).toBeGreaterThan(50)
    const later = (trait: 'gap' | 'force') => early.filter((index) => beats[index + 1][trait] > beats[index][trait]).length / early.length
    expect(later('gap')).toBeGreaterThan(0.95)
    expect(later('force')).toBeGreaterThan(0.95)
    expect(Math.min(...listen(3, false).map(({ gap }) => gap))).toBeGreaterThan(0.85)
  })
})

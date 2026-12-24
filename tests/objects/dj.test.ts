import { describe, expect, it } from 'vitest'
import { tweakAt } from '../../shared/objects/dj.ts'
import { NIGHT_SECONDS } from '../../shared/game/rules.ts'

const STEP = 0.02
const night = Array.from({ length: Math.round(NIGHT_SECONDS / STEP) }, (_, i) => tweakAt(i * STEP))

describe('dj', () => {
  it('loses control now and then but plays on for most of the night', () => {
    const share = night.filter((tweak) => tweak > 0).length / night.length
    expect(share).toBeGreaterThan(0.05)
    expect(share).toBeLessThan(0.2)
  })

  it('never loses control for long or at a regular beat', () => {
    const starts = night.flatMap((tweak, i) => (tweak > 0 && !night[i - 1] ? [i * STEP] : []))
    const ends = night.flatMap((tweak, i) => (tweak === 0 && night[i - 1] ? [i * STEP] : []))
    for (const [i, end] of ends.entries()) expect(end - starts[i]!).toBeLessThan(4)
    const waits = starts.slice(1).map((start, i) => start - starts[i]!)
    expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(5)
  })
})

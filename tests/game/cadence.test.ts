import { describe, expect, it } from 'vitest'
import { type Cadence, isFrameDue } from '../../src/game/cadence.ts'

const drawnPerSecond = (cadence: Cadence, hertz: number) => {
  let last = 0
  let drawn = 0
  for (let i = 1; i <= hertz; i++) {
    const now = (i * 1000) / hertz
    if (!isFrameDue(cadence, now - last)) continue
    last = now
    drawn++
  }
  return drawn
}

describe('isFrameDue', () => {
  it.each([[60, 60], [75, 75], [100, 100], [120, 60], [144, 72], [165, 82], [240, 80]])('draws a night on a %d Hz screen %d times a second', (hertz, frames) => {
    expect(drawnPerSecond(60, hertz)).toBe(frames)
  })

  it.each([[30, 30], [60, 30], [75, 25], [120, 30], [144, 28], [165, 33], [240, 30]])('draws a limited night on a %d Hz screen %d times a second', (hertz, frames) => {
    expect(drawnPerSecond(30, hertz)).toBe(frames)
  })

  it.each([60, 120, 144])('rests in the menu and while the night stands still on a %d Hz screen', (hertz) => {
    expect(drawnPerSecond('menu', hertz)).toBeLessThanOrEqual(30)
    expect(drawnPerSecond('frozen', hertz)).toBeLessThanOrEqual(4)
  })
})

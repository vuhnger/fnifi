import { describe, expect, it } from 'vitest'
import { HUD_SIZES } from '../../src/game/session/settings.ts'
import { hudScale } from '../../src/ui/hud/scale.ts'

describe('HUD scale', () => {
  it.each([[1280, 720], [1600, 900], [1920, 1080], [2560, 1440], [3840, 2160]])('takes the same share of a window of %i by %i', (width, height) => {
    expect(hudScale(width, height, 1) / height).toBeCloseTo(1 / 990)
  })

  it.each([[1440, 900], [1512, 860], [1728, 1117]])('is smaller than before on a MacBook of %i by %i', (width, height) => expect(hudScale(width, height, 1)).toBeLessThan(1))

  it('follows the shorter side of a wide or tall window', () => {
    expect(hudScale(3440, 1440, 1)).toBe(hudScale(2560, 1440, 1))
    expect(hudScale(1760, 3000, 1)).toBe(1)
  })

  it('multiplies by the size the player chose', () => {
    for (const size of Object.values(HUD_SIZES)) expect(hudScale(1920, 1080, size)).toBeCloseTo(hudScale(1920, 1080, 1) * size)
  })

  it.each([[390, 844], [844, 390], [600, 600]])('leaves enough room in a window of %i by %i', (width, height) => {
    const scales = [HUD_SIZES.least, 1, HUD_SIZES.most].map((size) => hudScale(width, height, size))
    expect(scales).toEqual([...scales].sort((a, b) => a - b))
    for (const scale of scales) expect(Math.min(width, height) / scale).toBeGreaterThanOrEqual(559.9)
  })
})

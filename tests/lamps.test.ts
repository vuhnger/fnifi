import { describe, expect, it } from 'vitest'
import { placeLamps } from '../src/render/lampLayout.ts'
import { Lamps } from '../src/render/lamps.ts'

const DT = 1 / 60

function countRefreshes(lamps: Lamps) {
  const refreshed = lamps.slots.filter(({ light }) => light.shadow.needsUpdate)
  for (const { light } of refreshed) light.shadow.needsUpdate = false
  return refreshed.length
}

describe('lamps', () => {
  it('redraws at most one lamp shadow per frame while walking past moving doors', () => {
    const lamps = new Lamps([])
    lamps.arrange(5, true)
    countRefreshes(lamps)
    let total = 0
    for (let frame = 0; frame < 600; frame++) {
      const x = 20 + frame * 0.1
      lamps.refreshNear(x, 15, 16)
      lamps.update(DT, 0, x, 1.6, 15)
      const refreshed = countRefreshes(lamps)
      expect(refreshed).toBeLessThanOrEqual(1)
      total += refreshed
    }
    expect(total).toBeGreaterThan(300)
  })

  it('gives a lamp its shadow before it lights up', () => {
    const lamps = new Lamps([])
    lamps.arrange(1, true)
    countRefreshes(lamps)
    lamps.update(DT, 0, 60, 1.6, 15)
    expect(lamps.slots[0]!.lamp).not.toBeNull()
    expect(countRefreshes(lamps)).toBe(1)
  })

  it('uploads only the panels that visibly change', () => {
    const lamps = new Lamps([])
    lamps.arrange(5, false)
    const colors = lamps.panels.instanceColor!
    lamps.update(DT, 0, 60, 1.6, 15)
    let uploads = 0
    for (let frame = 0; frame < 120; frame++) {
      colors.clearUpdateRanges()
      lamps.update(DT, 0, 60, 1.6, 15)
      uploads += colors.updateRanges.length
    }
    expect(uploads).toBeGreaterThan(0)
    expect(uploads / 120).toBeLessThan(lamps.panels.count / 10)
  })

  it('places every lamp once', () => {
    const spots = placeLamps()
    expect(spots.length).toBeGreaterThan(100)
    expect(new Set(spots.map(({ floor, x, z }) => `${floor}:${x}:${z}`)).size).toBe(spots.length)
  })
})

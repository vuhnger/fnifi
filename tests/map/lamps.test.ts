import { describe, expect, it } from 'vitest'
import { GRADING_HALL, beforeBoard } from '../../shared/objectives/grades.ts'
import { placeLamps } from '../../src/render/map/light/lampLayout.ts'
import { Lamps } from '../../src/render/map/light/lamps.ts'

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
      lamps.refreshAround({ floor: 0, x, z: 15 })
      lamps.update(DT, 0, x, 1.6, 15)
      const refreshed = countRefreshes(lamps)
      expect(refreshed).toBeLessThanOrEqual(1)
      total += refreshed
    }
    expect(total).toBeGreaterThan(300)
  })

  it('keeps every lamp shadow when the moving door is out of their reach', () => {
    const lamps = new Lamps([])
    lamps.arrange(5, true)
    for (let frame = 0; frame < 60; frame++) lamps.update(DT, 0, 60, 1.6, 15)
    countRefreshes(lamps)
    lamps.refreshAround({ floor: 0, x: 120, z: 15 })
    lamps.refreshAround({ floor: 5, x: 60, z: 15 })
    lamps.update(DT, 0, 60, 1.6, 15)
    expect(countRefreshes(lamps)).toBe(0)
    lamps.refreshAround({ floor: 0, x: 60, z: 15 })
    lamps.update(DT, 0, 60, 1.6, 15)
    expect(countRefreshes(lamps)).toBe(1)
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

  it.each([2, 5])('lights the blackboard with %i lamps only while grades are given', (count) => {
    const lamps = new Lamps([])
    lamps.arrange(count, false)
    lamps.setNight(9)
    const { x, z } = beforeBoard(3)
    const isBoardLit = (isLit: boolean) => {
      lamps.lightBoard(isLit)
      for (let frame = 0; frame < 240; frame++) lamps.update(DT, 0, x, 1.6, z)
      return lamps.slots.filter(({ lamp, light }) => lamp?.isAtBoard && light.intensity > 0).length
    }
    expect(isBoardLit(false)).toBe(0)
    expect(isBoardLit(true)).toBe(2)
    const rows = beforeBoard(8)
    for (let frame = 0; frame < 240; frame++) lamps.update(DT, 0, rows.x, 1.6, rows.z)
    expect(lamps.slots.filter(({ lamp, light }) => lamp?.room === GRADING_HALL.room && light.intensity > 0).every(({ lamp }) => lamp!.isAtBoard)).toBe(true)
    expect(isBoardLit(false)).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { shapes, pickVariant, variants } from '../../src/render/monster/variants.ts'

describe('variants', () => {
  it('shows only the first two shapes on the first night', () => {
    const seen = new Set(Array.from({ length: 12 }, (_, visit) => pickVariant(1, visit)))
    expect([...seen].sort()).toEqual(['grin', 'stare'])
  })

  it('reveals every shape by the last night', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, visit) => pickVariant(5, visit)))
    expect(seen.size).toBe(variants.length)
  })

  it('never repeats a shape twice in a row after the first night', () => {
    for (const night of [2, 3, 4, 5]) {
      for (let visit = 0; visit < 30; visit++) expect(pickVariant(night, visit)).not.toBe(pickVariant(night, visit + 1))
    }
  })

  it('shows him whole on the first night and rotten only in some shapes', () => {
    const isRotten = (variant: keyof typeof shapes) => shapes[variant].rot > 0.25
    expect([0, 1, 2].map((visit) => pickVariant(1, visit)).some(isRotten)).toBe(false)
    const rotten = variants.filter(isRotten)
    expect(rotten.length).toBeGreaterThan(0)
    expect(rotten.length).toBeLessThan(variants.length)
  })

  it('gives every shape finite proportions', () => {
    for (const shape of Object.values(shapes)) expect(Object.values(shape).filter((value) => typeof value === 'number').every(Number.isFinite)).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { shapes, variantFor, variants } from '../src/render/variants.ts'

describe('variants', () => {
  it('shows only the first two shapes on the first night', () => {
    const seen = new Set(Array.from({ length: 12 }, (_, visit) => variantFor(1, visit)))
    expect([...seen].sort()).toEqual(['grin', 'stare'])
  })

  it('reveals every shape by the last night', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, visit) => variantFor(5, visit)))
    expect(seen.size).toBe(variants.length)
  })

  it('never repeats a shape twice in a row after the first night', () => {
    for (const night of [2, 3, 4, 5]) {
      for (let visit = 0; visit < 30; visit++) expect(variantFor(night, visit)).not.toBe(variantFor(night, visit + 1))
    }
  })

  it('gives every shape finite proportions', () => {
    for (const shape of Object.values(shapes)) expect(Object.values(shape).filter((value) => typeof value === 'number').every(Number.isFinite)).toBe(true)
  })
})

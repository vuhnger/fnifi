import { expect, test } from 'vitest'
import { stairs } from '../../shared/map/building.ts'
import { cutOut } from '../../src/render/engine/rects.ts'
import { holesAbove } from '../../src/render/map/shell/structure.ts'

const getArea = ({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) => (x1 - x0) * (z1 - z0)

test('cutting holes keeps everything around them and nothing inside', () => {
  const area = { x0: 0, x1: 10, z0: 0, z1: 10 }
  const parts = cutOut([area], [{ x0: 2, x1: 4, z0: 2, z1: 5 }, { x0: 9, x1: 12, z0: -1, z1: 1 }])
  expect(parts.reduce((sum, part) => sum + getArea(part), 0)).toBeCloseTo(100 - 6 - 1)
})

test('the ground outside is open above every stair to the basement', () => {
  const ground = cutOut([{ x0: -280, x1: 280, z0: -50, z1: 240 }], holesAbove(-1))
  for (const { rect } of stairs.filter(({ floor }) => floor === -1)) {
    const x = (rect.x0 + rect.x1) / 2
    const z = (rect.z0 + rect.z1) / 2
    expect(ground.some((part) => x > part.x0 && x < part.x1 && z > part.z0 && z < part.z1)).toBe(false)
  }
})

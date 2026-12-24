import { expect, test } from 'vitest'
import { createCloud } from '../../src/render/engine/noise.ts'

test('the baked clouds spread like the layered noise they replace and tile without a seam', () => {
  const cloud = createCloud()
  const size = Math.cbrt(cloud.length)
  const mean = cloud.reduce((sum, value) => sum + value, 0) / cloud.length / 255
  expect(mean).toBeGreaterThan(0.42)
  expect(mean).toBeLessThan(0.52)
  expect(Math.max(...cloud.slice(0, size ** 2))).toBeGreaterThan(130)
  const jump = (from: number, to: number) => {
    let sum = 0
    for (let row = 0; row < size ** 2; row++) sum += Math.abs(cloud[row * size + from] - cloud[row * size + to])
    return sum / size ** 2
  }
  expect(jump(size - 1, 0)).toBeLessThan(jump(30, 31) * 1.5)
})

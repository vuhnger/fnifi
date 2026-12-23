import { describe, expect, it } from 'vitest'
import { Pacer, gradeMachine } from '../src/render/quality.ts'

const run = (pacer: Pacer, seconds: number, frame: number) => {
  let changes = 0
  for (let time = 0; time < seconds; time += frame) if (pacer.frame(frame)) changes++
  return changes
}

describe('Pacer', () => {
  it('leaves a steady sixty alone', () => {
    const pacer = new Pacer()
    expect(run(pacer, 60, 1 / 60)).toBe(0)
    expect(pacer.scale).toBe(1)
  })

  it('shrinks on a slow machine until it asks for a lower tier', () => {
    const pacer = new Pacer()
    run(pacer, 30, 1 / 20)
    expect(pacer.scale).toBe(0.5)
    expect(pacer.exhausted).toBe(true)
  })

  it('recovers when the load passes', () => {
    const pacer = new Pacer()
    run(pacer, 4, 1 / 20)
    const low = pacer.scale
    expect(low).toBeLessThan(1)
    run(pacer, 120, 1 / 60)
    expect(pacer.scale).toBeGreaterThan(low)
  })

  it('ignores a single long stall such as a hidden tab', () => {
    const pacer = new Pacer()
    pacer.frame(8)
    expect(run(pacer, 5, 1 / 60)).toBe(0)
  })
})

describe('gradeMachine', () => {
  const machine = { renderer: '', cores: 8, memory: 8, mobile: false }
  it.each([
    ['Google SwiftShader', 'potato'],
    ['ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)', 'potato'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', 'low'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', 'low'],
    ['ANGLE (NVIDIA, NVIDIA GeForce GTX 1060)', 'medium'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3070)', 'high'],
  ])('%s runs on %s', (renderer, expected) => expect(gradeMachine({ ...machine, renderer })).toBe(expected))

  it('lowers the tier on a weak processor regardless of the graphics card', () => {
    expect(gradeMachine({ ...machine, renderer: 'NVIDIA GeForce RTX 3070', cores: 2 })).toBe('potato')
  })
})

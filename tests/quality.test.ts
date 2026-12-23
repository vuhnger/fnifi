import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { Lamps } from '../src/render/lamps.ts'
import { Finish, Pacer, buildOf, gradeMachine, lowerQuality, qualities, sameBuild } from '../src/render/quality.ts'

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

  it.each([[1 / 30, 1], [1 / 60, 0.5]])('judges thirty frames a second against a display that allows a frame every %d s', (frameCap, scale) => {
    const pacer = new Pacer(frameCap)
    run(pacer, 60, 1 / 30)
    expect(pacer.scale).toBe(scale)
    expect(pacer.exhausted).toBe(scale < 1)
  })

  it('still lowers a machine too slow for its capped display', () => {
    const pacer = new Pacer(1 / 30)
    run(pacer, 60, 1 / 15)
    expect(pacer.exhausted).toBe(true)
  })

  it('shrinks on a slow machine until it asks for a lower tier', () => {
    const pacer = new Pacer()
    run(pacer, 30, 1 / 20)
    expect(pacer.scale).toBe(0.5)
    expect(pacer.exhausted).toBe(true)
  })

  it('notices a machine that misses every third frame', () => {
    const pacer = new Pacer()
    for (let frame = 0; frame < 600; frame++) pacer.frame(frame % 3 === 0 ? 1 / 30 : 1 / 60)
    expect(pacer.scale).toBeLessThan(1)
  })

  it('takes a bigger step the slower the machine is', () => {
    const firstStep = (frame: number) => {
      const pacer = new Pacer()
      while (!pacer.frame(frame));
      return pacer.scale
    }
    expect(firstStep(1 / 20)).toBeLessThan(firstStep(1 / 40))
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

describe('lowerQuality', () => {
  it('walks down to potato and stops', () => {
    expect([lowerQuality('high'), lowerQuality('low'), lowerQuality('potato')]).toEqual(['medium', 'potato', undefined])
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
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)', 'high'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'medium'],
  ])('%s runs on %s', (renderer, expected) => expect(gradeMachine({ ...machine, renderer })).toBe(expected))

  it('lowers the tier on a weak processor regardless of the graphics card', () => {
    expect(gradeMachine({ ...machine, renderer: 'NVIDIA GeForce RTX 3070', cores: 2 })).toBe('potato')
  })
})

describe('switching tier', () => {
  it('gives every surface its own material back after a trip through potato', () => {
    const wall = new THREE.MeshStandardMaterial({ color: 0x884422 })
    const steel = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1 })
    const sign = new THREE.MeshBasicMaterial()
    const [left, right, mixed] = [new THREE.Mesh(undefined, wall), new THREE.Mesh(undefined, wall), new THREE.Mesh(undefined, [steel, sign])]
    const finish = new Finish(new THREE.Group().add(left, right, mixed))
    finish.set(true)
    const flat = left.material as THREE.Material
    expect(flat).toBeInstanceOf(THREE.MeshLambertMaterial)
    expect(right.material).toBe(flat)
    expect(mixed.material[1]).toBe(sign)
    finish.set(false)
    expect([left.material, right.material, mixed.material]).toEqual([wall, wall, [steel, sign]])
    expect(left.material).toBe(wall)
    finish.set(true)
    expect(left.material).toBe(flat)
  })

  it('lights only as many lamps as the tier allows', () => {
    const lamps = new Lamps([])
    const lit = () => lamps.slots.filter(({ light }) => light.visible).length
    for (const { lamps: count, shadows } of Object.values(qualities)) {
      lamps.arrange(count, shadows)
      for (let frame = 0; frame < 60; frame++) lamps.update(1 / 30, 0, 60, 1.6, 15)
      expect(lit()).toBe(count)
      expect(lamps.slots.slice(0, count).filter(({ lamp }) => lamp).length).toBe(count)
      expect(lamps.slots.every(({ light }) => light.castShadow === shadows)).toBe(true)
    }
  })

  it('recompiles only when lights or materials differ', () => {
    const high = buildOf(qualities.high)
    expect(sameBuild(high, buildOf({ ...qualities.high, view: 10, ratio: 0.5, fog: 1, clutter: 3, occlusion: false, torch: 256 }))).toBe(true)
    for (const change of [{ lamps: 1 }, { shadows: false }, { effects: false }, { torch: 0 }]) expect(sameBuild(high, buildOf({ ...qualities.high, ...change }))).toBe(false)
  })
})

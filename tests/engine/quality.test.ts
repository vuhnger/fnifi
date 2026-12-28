import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { Lamps } from '../../src/render/map/light/lamps.ts'
import { Finish } from '../../src/render/engine/look.ts'
import { Pacer, getBuild, gradeMachine, lowerQuality, nameCard, getPixelRatio, qualities, sameBuild } from '../../src/render/engine/quality.ts'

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

  it('keeps a picked quality sharp on a machine that cannot keep up', () => {
    const pacer = new Pacer(1 / 60, true)
    run(pacer, 60, 1 / 10)
    expect(pacer.scale).toBe(0.75)
  })

  it('does not judge the stalls right after a load', () => {
    const pacer = new Pacer()
    expect(run(pacer, 2, 1 / 5)).toBe(0)
    expect(run(pacer, 30, 1 / 60)).toBe(0)
  })

  it('ignores a single long stall such as a hidden tab', () => {
    const pacer = new Pacer()
    pacer.frame(8)
    expect(run(pacer, 5, 1 / 60)).toBe(0)
  })
})

describe('pixels', () => {
  it('fills a small screen at the picked sharpness and never more than the budget on a big one', () => {
    expect(getPixelRatio(qualities.high, 1280, 720, 2)).toBe(1.5)
    expect(getPixelRatio(qualities.high, 1920, 1080, 1)).toBe(1)
    for (const quality of Object.values(qualities)) expect(3840 * 2160 * getPixelRatio(quality, 3840, 2160, 2) ** 2).toBeCloseTo(quality.megapixels * 1e6)
  })

  it('stays sharp on a fast screen as long as the game is smooth', () => {
    const pacer = new Pacer(1 / 144)
    for (let i = 0; i < 6000; i++) pacer.frame(1 / 55)
    expect(pacer.scale).toBe(1)
    expect(pacer.exhausted).toBe(false)
  })
})

describe('lowerQuality', () => {
  it('walks down to potato and stops', () => {
    expect([lowerQuality('high'), lowerQuality('low'), lowerQuality('potato')]).toEqual(['medium', 'potato', undefined])
  })
})

describe('gradeMachine', () => {
  const machine = { renderer: '', cores: 8, memory: 8 }
  it.each([
    ['Google SwiftShader', 'potato'],
    ['ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)', 'potato'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', 'low'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', 'low'],
    ['ANGLE (NVIDIA, NVIDIA GeForce GTX 1060)', 'medium'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3070)', 'high'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)', 'medium'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'medium'],
  ])('%s runs on %s', (renderer, expected) => expect(gradeMachine({ ...machine, renderer })).toBe(expected))

  it('lowers the tier on a weak processor regardless of the graphics card', () => {
    expect(gradeMachine({ ...machine, renderer: 'NVIDIA GeForce RTX 3070', cores: 2 })).toBe('potato')
  })
})

describe('nameCard', () => {
  it.each([
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti (0x00002489) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'NVIDIA GeForce RTX 3060 Ti'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 770 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) UHD Graphics 770'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)', 'Apple M2 Pro'],
    ['Apple GPU', 'Apple GPU'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', null],
    ['', null],
  ])('reads %s', (renderer, expected) => expect(nameCard(renderer)).toBe(expected))
})

describe('switching tier', () => {
  it.each([
    ['flat', THREE.MeshLambertMaterial],
    ['soft', THREE.MeshPhongMaterial],
  ] as const)('gives every surface its own material back after a while in the %s look', (look, kind) => {
    const wall = new THREE.MeshStandardMaterial({ color: 0x884422 })
    const steel = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1 })
    const sign = new THREE.MeshBasicMaterial()
    const [left, right, mixed] = [new THREE.Mesh(undefined, wall), new THREE.Mesh(undefined, wall), new THREE.Mesh(undefined, [steel, sign])]
    const finish = new Finish(new THREE.Group().add(left, right, mixed))
    finish.set(look)
    const simple = left.material as THREE.Material
    expect(simple).toBeInstanceOf(kind)
    expect(right.material).toBe(simple)
    expect(mixed.material[1]).toBe(sign)
    finish.set('rich')
    expect([left.material, right.material, mixed.material]).toEqual([wall, wall, [steel, sign]])
    expect(left.material).toBe(wall)
    finish.set(look)
    expect(left.material).toBe(simple)
  })

  it('goes from one simple look to the other by way of the real material', () => {
    const wall = new THREE.MeshStandardMaterial({ color: 0x884422 })
    const mesh = new THREE.Mesh(undefined, wall)
    const finish = new Finish(new THREE.Group().add(mesh))
    finish.set('soft')
    finish.set('flat')
    expect(mesh.material).toBeInstanceOf(THREE.MeshLambertMaterial)
    finish.set('rich')
    expect(mesh.material).toBe(wall)
  })

  it('dresses what the night puts in later like the rest', () => {
    const wood = new THREE.MeshStandardMaterial()
    const [table, chair] = [new THREE.Mesh(undefined, wood), new THREE.Mesh(undefined, wood)]
    const room = new THREE.Group().add(table)
    const finish = new Finish(room)
    finish.set('soft')
    room.add(chair)
    finish.dress()
    expect(chair.material).toBeInstanceOf(THREE.MeshPhongMaterial)
    expect(chair.material).toBe(table.material)
  })

  it('does not turn a painted model with a metal map into bare metal', () => {
    const chair = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, metalnessMap: new THREE.Texture() })
    const mesh: THREE.Mesh = new THREE.Mesh(undefined, chair)
    new Finish(new THREE.Group().add(mesh)).set('soft')
    const { specular, color } = mesh.material as THREE.MeshPhongMaterial
    expect(specular.r).toBeCloseTo(0.04)
    expect(color.r).toBe(1)
  })

  it('keeps the decay and the relief of a wall in the soft look', () => {
    const wall = new THREE.MeshStandardMaterial({ normalMap: new THREE.Texture() })
    let isDecayed = false
    wall.onBeforeCompile = () => { isDecayed = true }
    wall.customProgramCacheKey = () => 'weather'
    const mesh: THREE.Mesh = new THREE.Mesh(undefined, wall)
    new Finish(new THREE.Group().add(mesh)).set('soft')
    const soft = mesh.material as THREE.MeshPhongMaterial
    soft.onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' } as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(isDecayed).toBe(true)
    expect(soft.normalMap).toBe(wall.normalMap)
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
    const high = getBuild(qualities.high)
    expect(sameBuild(high, getBuild({ ...qualities.high, view: 10, ratio: 0.5, clutter: 3, occlusion: false, torch: 256 }))).toBe(true)
    for (const change of [{ lamps: 1 }, { shadows: false }, { effects: false }, { look: 'flat' as const }, { torch: 0 }]) expect(sameBuild(high, getBuild({ ...qualities.high, ...change }))).toBe(false)
  })
})

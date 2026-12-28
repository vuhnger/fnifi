import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { seatLook } from '../../shared/player/look.ts'
import { getCostume, wornLook } from '../../src/render/player/costumes.ts'
import { measureHeights } from '../../src/render/player/heights.ts'
import { clothColor } from '../../src/render/player/repaint.ts'
import strings from '../../src/locales/en.json' with { type: 'json' }

const plain = seatLook(1)
const dressed = (name: string) => ({ ...plain, costume: strings.look.choices.costume.indexOf(name) })

describe('costumes', () => {
  it('own', () => {
    expect(wornLook(plain)).toEqual(plain)
    expect(clothColor('jacket', plain)).toBe(clothColor('jacket', { ...plain, costume: 0 }))
  })

  it('underwear', () => {
    const look = dressed('Underwear')
    expect(clothColor('jacket', look)).toBe(clothColor('skin', look))
    expect(clothColor('trousers', look)).toBe(clothColor('skin', look))
    expect(getCostume(look).band?.cloth).toBe('trousers')
  })

  it('hobo', () => {
    const look = wornLook(dressed('Hobo'))
    expect([strings.look.choices.headwear[look.headwear], strings.look.choices.beard[look.beard]]).toEqual(['Beanie', 'Long beard'])
  })

  it('afterski', () => {
    const look = dressed('Afterski')
    expect(strings.look.choices.headwear[wornLook(look).headwear]).toBe('Ski goggles')
    expect(clothColor('jacket', look)).toBe(clothColor('trousers', look))
  })

  it('preppy', () => expect(getCostume(dressed('Preppy')).hasSweater).toBe(true))
})

describe('measureHeights', () => {
  it('quad', () => {
    const geometry = new THREE.PlaneGeometry(1, 2).translate(0, 1, 0)
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(16).fill(0), 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(4).fill([1, 0, 0, 0]).flat(), 4))
    const mesh = new THREE.SkinnedMesh(geometry)
    const bone = new THREE.Bone()
    mesh.add(bone)
    mesh.bind(new THREE.Skeleton([bone]))
    const heights = measureHeights(mesh, 8, 8)
    expect(heights.every((height) => height >= 0 && height <= 2)).toBe(true)
    expect(heights[7 * 8 + 4]).toBeGreaterThan(1.6)
    expect(heights[4]).toBeLessThan(0.4)
  })
})

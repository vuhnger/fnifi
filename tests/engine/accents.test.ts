import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { Accents } from '../../src/render/engine/accents.ts'

const visibleLights = (root: THREE.Object3D) => {
  let count = 0
  root.traverseVisible((object) => object instanceof THREE.Light && count++)
  return count
}

describe('accents', () => {
  it('lends the one shared light to the source that matters most where the player stands', () => {
    const near = new THREE.PointLight(0xff0000, 1.5, 3)
    const far = new THREE.PointLight(0x00ff00, 7, 9)
    far.position.set(20, 0, 0)
    const sources = new THREE.Group().add(near, far)
    const accents = new Accents([sources], 1)
    const [shared] = accents.root.children as THREE.PointLight[]
    accents.update(new THREE.Vector3())
    expect([shared!.color.getHex(), shared!.intensity]).toEqual([0xff0000, 1.5])
    accents.update(new THREE.Vector3(19, 0, 0))
    expect([shared!.color.getHex(), shared!.position.x]).toEqual([0x00ff00, 20])
  })

  it('costs the same number of lights however many sources there are', () => {
    const sources = new THREE.Group().add(...Array.from({ length: 6 }, () => new THREE.SpotLight(0xffffff, 1)), new THREE.PointLight())
    const accents = new Accents([sources], 2)
    expect(visibleLights(new THREE.Group().add(sources, accents.root))).toBe(3)
  })

  it('goes dark when every source does', () => {
    const lamp = new THREE.SpotLight(0xffffff, 40)
    const accents = new Accents([lamp], 1)
    const shared = accents.root.children.find((child) => child instanceof THREE.SpotLight)!
    accents.update(new THREE.Vector3())
    expect(shared.intensity).toBe(40)
    lamp.intensity = 0
    accents.update(new THREE.Vector3())
    expect(shared.intensity).toBe(0)
  })
})

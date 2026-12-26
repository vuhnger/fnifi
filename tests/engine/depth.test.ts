import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { assignDepthMaterials, withDepthMaterials } from '../../src/render/engine/depth.ts'

const createCaster = (material: THREE.Material) => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { castShadow: true })

describe('depth materials', () => {
  it('belong to one surface material each, so no caster changes the shader of another', () => {
    const [front, both] = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })]
    const [first, second, third] = [createCaster(front), createCaster(front), createCaster(both)]
    const casters = assignDepthMaterials(new THREE.Group().add(first, second, third, new THREE.Mesh(first.geometry, front)))
    expect(casters).toEqual([first, second, third])
    expect(second.customDepthMaterial).toBe(first.customDepthMaterial)
    expect(third.customDepthMaterial).not.toBe(first.customDepthMaterial)
    expect(first.customDistanceMaterial!.side).toBe(THREE.BackSide)
    expect(third.customDistanceMaterial!.side).toBe(THREE.DoubleSide)
  })

  it('follow the first material of a caster with one for each side', () => {
    const glass = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 })
    const box = new THREE.Mesh(new THREE.BufferGeometry(), [glass, new THREE.MeshStandardMaterial()])
    box.castShadow = true
    assignDepthMaterials(box)
    expect(box.customDepthMaterial).toMatchObject({ side: THREE.DoubleSide, alphaTest: 0.5 })
  })

  it('are worn while they compile and taken off afterwards', () => {
    const caster = createCaster(new THREE.MeshStandardMaterial())
    const { material } = caster
    const worn: unknown[] = []
    withDepthMaterials(caster, () => worn.push(caster.material))
    expect(worn).toEqual([caster.customDepthMaterial, caster.customDistanceMaterial])
    expect(caster.material).toBe(material)
  })
})

import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { Pantemannen } from '../../src/render/monster/pantemannen.ts'
import { bindMatrix } from '../../src/render/characters/skin.ts'
import { loadPantemannen } from '../support/model.ts'
import { FABRIC, FABRIC_STEP } from '../../src/render/monster/threadbare.ts'

const TRIANGLE_LIMIT = 8_000

function findBody(root: THREE.Object3D) {
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((mesh) => {
    if (mesh instanceof THREE.SkinnedMesh && mesh.material.name === 'body') meshes.push(mesh)
  })
  return meshes[0]
}

describe('the clothes of the Pantemann', () => {
  let model: THREE.Object3D
  let body: THREE.SkinnedMesh
  let bare: { geometry: THREE.BufferGeometry; count: number }

  beforeAll(async () => {
    const cast = await loadPantemannen()
    model = cast.characters.pantemannen
    const { geometry } = findBody(model)
    bare = { geometry, count: geometry.index!.count }
    body = findBody(new Pantemannen(cast).root)
  }, 60_000)

  it('are sewn from finite points that follow his bones completely', () => {
    const { position, normal, uv, color, skinWeight } = body.geometry.attributes
    for (const attribute of [position, normal, uv, color, skinWeight]) expect([...attribute.array].every(Number.isFinite)).toBe(true)
    const weight = new THREE.Vector4()
    for (let i = 0; i < skinWeight.count; i++) {
      weight.fromBufferAttribute(skinWeight as THREE.BufferAttribute, i)
      expect(weight.x + weight.y + weight.z + weight.w).toBeCloseTo(1, 1)
    }
  })

  it('stay cheap enough for a slow laptop', () => {
    expect(body.geometry.index!.count / 3).toBeLessThan(TRIANGLE_LIMIT)
  })

  it('leave the loaded model as it was', () => {
    expect(findBody(model).geometry).toBe(bare.geometry)
    expect(bare.geometry.index!.count).toBe(bare.count)
    expect(body.geometry).not.toBe(bare.geometry)
  })

  it('make him wider than his body, with a torn hem that hangs unevenly', () => {
    const listPoints = ({ attributes: { position, uv } }: THREE.BufferGeometry) => {
      const toBind = bindMatrix(body)
      return Array.from({ length: position.count }, (_, i) => ({
        at: new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toBind),
        fabric: Math.floor(uv.getX(i) / FABRIC_STEP),
      })).filter(({ at }) => Math.abs(at.x) < 0.4 && at.y > 0.6)
    }
    const getSpan = (geometry: THREE.BufferGeometry) => Math.max(...listPoints(geometry).filter(({ at }) => at.y > 0.76 && at.y < 0.9).map(({ at }) => Math.abs(at.x)))
    expect(getSpan(body.geometry)).toBeGreaterThan(getSpan(bare.geometry) + 0.03)
    const tweed = listPoints(body.geometry).filter(({ fabric }) => fabric === FABRIC.tweed)
    const hemOn = (side: number) => Math.min(...tweed.filter(({ at }) => at.x * side > 0.08).map(({ at }) => at.y))
    expect(Math.abs(hemOn(1) - hemOn(-1))).toBeGreaterThan(0.01)
  })
})

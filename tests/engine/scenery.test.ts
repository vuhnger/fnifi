import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createOutline, createShadowGeometry, mergeByMaterial, mergeGeometries } from '../../src/render/engine/geometry.ts'
import { Scenery } from '../../src/render/map/scenery.ts'

const REACH = { structure: 60, detail: 20, shadow: 40 }
const box = mergeGeometries([{ geometry: new THREE.BoxGeometry(1, 1, 1), matrix: new THREE.Matrix4() }])
const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0.5, 8)

function createScenery(places: { x: number; floor: number }[]) {
  const light = new THREE.SpotLight()
  const scenery = new Scenery([light])
  const material = new THREE.MeshStandardMaterial()
  const pieces = places.map(({ x, floor }) => scenery.add(box, material, at(x), { floor, kind: 'detail', receivesShadow: true, canMove: true }))
  const shadows = places.map(({ x, floor }) => scenery.addShadow(createOutline(box), at(x), floor, { canMove: true }))
  scenery.build()
  return { light, scenery, pieces, shadows }
}

const isShown = ({ mesh, id }: { mesh: THREE.Mesh | null; id: number }) => mesh!.visible && (mesh as THREE.BatchedMesh).getVisibleAt(id)

describe('scenery', () => {
  it('draws pieces of one material together', () => {
    const { scenery } = createScenery([{ x: 40, floor: 0 }, { x: 42, floor: 0 }, { x: 44, floor: 0 }])
    expect(scenery.root.children).toHaveLength(2)
  })

  it('fuses fixed neighbours into one draw and keeps far ones apart', () => {
    const scenery = new Scenery([])
    const material = new THREE.MeshStandardMaterial()
    for (const x of [41, 42, 43, 90]) scenery.add(box, material, at(x), { floor: 0, kind: 'detail', receivesShadow: true })
    scenery.build()
    const [batch] = scenery.root.children as THREE.BatchedMesh[]
    expect(batch!.instanceCount).toBe(2)
    const bounds = [0, 1].map((id) => batch!.getBoundingBoxAt(id, new THREE.Box3())!.applyMatrix4(batch!.getMatrixAt(id, new THREE.Matrix4()))).sort((a, b) => a.min.x - b.min.x)
    expect(bounds.map(({ min, max }) => [min.x, max.x])).toEqual([[40.5, 43.5], [89.5, 90.5]])
    scenery.show(0, 42, REACH)
    expect([0, 1].filter((id) => batch!.getVisibleAt(id))).toHaveLength(1)
  })

  it('batches shapes that come without an index', () => {
    const scenery = new Scenery([])
    const material = new THREE.MeshStandardMaterial()
    const shapes = [40, 42].map((x) => scenery.add(new THREE.BoxGeometry().toNonIndexed(), material, at(x), { floor: 0, kind: 'detail', receivesShadow: true, canMove: true }))
    scenery.build()
    scenery.show(0, 42, REACH)
    expect(shapes.map(isShown)).toEqual([true, true])
  })

  it('hides distant pieces and floors out of sight', () => {
    const { scenery, pieces, shadows } = createScenery([{ x: 40, floor: 0 }, { x: 90, floor: 0 }, { x: 40, floor: 3 }])
    scenery.show(0, 42, REACH)
    expect(pieces.map(isShown)).toEqual([true, false, false])
    expect(shadows.map(isShown)).toEqual([true, false, false])
  })

  it('shows the pieces again when the player has walked, changed floor or changed reach', () => {
    const { scenery, pieces } = createScenery([{ x: 40, floor: 0 }, { x: 70, floor: 0 }])
    scenery.show(0, 42, REACH)
    scenery.show(0, 42.5, REACH)
    expect(pieces.map(isShown)).toEqual([true, false])
    scenery.show(0, 60, REACH)
    expect(pieces.map(isShown)).toEqual([true, true])
    scenery.show(0, 60, { ...REACH, detail: 12 })
    expect(pieces.map(isShown)).toEqual([false, true])
    scenery.show(3, 60, REACH)
    expect(scenery.root.children.some(({ visible }) => visible)).toBe(false)
  })

  it('draws nothing at all when every piece is out of reach', () => {
    const { scenery } = createScenery([{ x: 40, floor: 0 }, { x: 42, floor: 0 }])
    scenery.show(3, 42, REACH)
    expect(scenery.root.children.some(({ visible }) => visible)).toBe(false)
  })

  it('casts shadows only into the views of its lights', () => {
    const { light, shadows } = createScenery([{ x: 40, floor: 0 }, { x: 42, floor: 0 }])
    const { mesh } = shadows[0]!
    expect(mesh!.intersectsFrustum(light.shadow.getFrustum())).toBe(true)
    expect(mesh!.intersectsFrustum(new THREE.Frustum())).toBe(false)
  })

  it('moves a single piece without touching the others', () => {
    const { scenery, pieces } = createScenery([{ x: 40, floor: 0 }, { x: 42, floor: 0 }])
    scenery.move(pieces[0]!, at(50))
    const placed = pieces.map(({ mesh, id }) => (mesh as THREE.BatchedMesh).getMatrixAt(id, new THREE.Matrix4()).elements[12])
    expect(placed).toEqual([50, 42])
  })

  it('takes over fixed meshes and leaves moving ones alone', () => {
    const { scenery } = createScenery([])
    const group = new THREE.Group()
    const fixed = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial())
    fixed.matrixAutoUpdate = false
    const moving = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial())
    group.add(fixed, moving)
    scenery.absorb(group)
    scenery.build()
    expect(group.children).toEqual([moving])
    expect(scenery.root.children).toHaveLength(1)
  })
})

describe('createShadowGeometry', () => {
  it('drops the detail a shadow cannot show', () => {
    const sphere = new THREE.SphereGeometry(0.1, 32, 32)
    expect(createShadowGeometry(sphere, 0.05).index!.count).toBeLessThan(sphere.index!.count / 4)
  })
})

describe('mergeByMaterial', () => {
  it('joins the parts of each material into one geometry where they stand', () => {
    const [glass, label] = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]
    const part = (material: THREE.Material, x: number) => ({ geometry: new THREE.BoxGeometry(1, 1, 1), matrix: at(x), material })
    const merged = mergeByMaterial([part(glass, 0), part(label, 5), part(glass, 10)])
    expect(merged.map(({ material }) => material)).toEqual([glass, label])
    merged[0]!.geometry.computeBoundingBox()
    const { min, max } = merged[0]!.geometry.boundingBox!
    expect([min.x, max.x]).toEqual([-0.5, 10.5])
  })
})

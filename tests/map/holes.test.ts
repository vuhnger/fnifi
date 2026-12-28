import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { FLOOR_HEIGHT, type Opening, breaches, doors, passages } from '../../shared/map/building.ts'
import { props } from '../../shared/map/furniture/furniture.ts'
import { FINISHES, type Materials } from '../../src/render/engine/materials.ts'
import { equipment } from '../../src/render/map/props/equipment.ts'
import { placement } from '../../src/render/map/props/props.ts'
import { Scenery } from '../../src/render/map/scenery.ts'
import { Breaches } from '../../src/render/map/shell/breaches.ts'
import { buildStructure } from '../../src/render/map/shell/structure.ts'

const REACH = { structure: 60, detail: 20, shadow: 40 }
const SIDES = [-1, 1]
const STEPS = [-0.4, -0.2, 0, 0.2, 0.4]
const HEIGHTS = [0.4, 0.8, 1.2, 1.6]
const LOOK_FROM = 3

const materials = Object.fromEntries(Object.keys(FINISHES).map((finish) => [finish, new THREE.MeshStandardMaterial()])) as unknown as Materials
const scenery = new Scenery([])
const holes = new Breaches(materials, scenery)

function drawnRanges(mesh: THREE.Mesh, camera: THREE.Camera): [start: number, count: number][] {
  if (!(mesh instanceof THREE.BatchedMesh)) return [[0, mesh.geometry.index!.count]]
  mesh.onBeforeRender({} as THREE.WebGLRenderer, null!, camera, mesh.geometry, mesh.material as THREE.Material, null!)
  const { _multiDrawStarts, _multiDrawCounts, _multiDrawCount, _multiDrawBytesPerElement } = mesh as unknown as { _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number; _multiDrawBytesPerElement: number }
  return Array.from({ length: _multiDrawCount }, (_, i) => [_multiDrawStarts[i]! / _multiDrawBytesPerElement, _multiDrawCounts[i]!])
}

const getCenter = ({ floor, x, z }: Opening) => new THREE.Vector3(x, floor * FLOOR_HEIGHT + 1, z)

function lookAt(opening: Opening, side: number) {
  const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 100)
  const center = getCenter(opening)
  camera.position.copy(center).add(new THREE.Vector3(opening.alongX ? 0 : side * LOOK_FROM, 0, opening.alongX ? side * LOOK_FROM : 0))
  camera.lookAt(center)
  camera.updateMatrixWorld()
  return camera
}

function trianglesSeen(opening: Opening, side: number) {
  const camera = lookAt(opening, side)
  const box = new THREE.Box3().setFromCenterAndSize(getCenter(opening), new THREE.Vector3(1, 2, 1))
  scenery.show(opening.floor, opening.x, REACH)
  return scenery.root.children.flatMap((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.visible || mesh.castShadow) return []
    const { attributes, index } = mesh.geometry
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(attributes.position as THREE.BufferAttribute, index!.getX(i))
    const found: THREE.Triangle[] = []
    for (const [start, count] of drawnRanges(mesh, camera)) {
      for (let i = start; i < start + count; i += 3) {
        const triangle = new THREE.Triangle(corner(i), corner(i + 1), corner(i + 2))
        if (box.intersectsTriangle(triangle)) found.push(triangle)
      }
    }
    return found
  })
}

function shareCovered(opening: Opening, side: number) {
  const triangles = trianglesSeen(opening, side)
  const looks = STEPS.flatMap((along) => HEIGHTS.map((y) => {
    const from = new THREE.Vector3(opening.x + (opening.alongX ? along : side), opening.floor * FLOOR_HEIGHT + y, opening.z + (opening.alongX ? side : along))
    const ray = new THREE.Ray(from, opening.alongX ? new THREE.Vector3(0, 0, -side) : new THREE.Vector3(-side, 0, 0))
    return triangles.some(({ a, b, c }) => {
      const hit = ray.intersectTriangle(a, b, c, true, new THREE.Vector3())
      return hit !== null && hit.distanceTo(from) < 1.5
    })
  }))
  return looks.filter(Boolean).length / looks.length
}

const coverOnBothSides = () => breaches.map((breach) => SIDES.map((side) => shareCovered(breach, side)))

describe('the holes in the walls', () => {
  beforeAll(() => {
    for (const { mesh } of buildStructure(materials)) scenery.add(mesh.geometry, mesh.material, mesh.matrix, { floor: Math.floor(new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3()).y / FLOOR_HEIGHT), kind: 'structure', receivesShadow: true })
    scenery.build()
  })

  it('look like a wall from both sides until they open, and like a hole from both sides afterwards', { timeout: 60_000 }, () => {
    expect(coverOnBothSides()).toEqual(breaches.map(() => [1, 1]))
    holes.sync(passages.map(({ id }) => id >= doors.length))
    expect(coverOnBothSides()).toEqual(breaches.map(() => [0, 0]))
  })

  it('have nothing hanging across them, and neither have the doors', () => {
    const hung = props.flatMap((prop) => {
      const build = (equipment as Partial<Record<string, (typeof equipment)['screen']>>)[prop.model]
      if (!build || prop.y === 0) return []
      const area = new THREE.Box3()
      build({ box: (_, x0, y0, z0, x1, y1, z1) => area.union(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1))), quad: () => {} })
      return [{ prop, area: area.applyMatrix4(placement(prop)) }]
    })
    const covered = passages.flatMap((passage) => {
      const [along, across] = [passage.width - 0.1, 0.5]
      const way = new THREE.Box3().setFromCenterAndSize(getCenter(passage), new THREE.Vector3(passage.alongX ? along : across, 1.8, passage.alongX ? across : along))
      return hung.filter(({ area }) => area.intersectsBox(way)).map(({ prop }) => [passage.id, prop.model, prop.room])
    })
    expect(hung.length).toBeGreaterThan(20)
    expect(covered).toEqual([])
  })
})

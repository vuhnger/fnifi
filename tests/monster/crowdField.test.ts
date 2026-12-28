import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CROWD } from '../../shared/game/rules.ts'
import type { SceneView } from '../../shared/game/state.ts'
import { type Figure, writePack } from '../../shared/monster/pack.ts'
import type { Cast } from '../../src/render/characters/character.ts'
import { CrowdField } from '../../src/render/monster/crowd.ts'

const FRAME = 1 / 60
const POSES = 5
const built = vi.hoisted(() => ({ poses: 0 }))

vi.mock('../../src/render/monster/classmate.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/render/monster/classmate.ts')>()
  const box = () => new THREE.BoxGeometry().toNonIndexed().deleteAttribute('uv').setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(108), 3))
  return {
    ...original,
    *createClassmate() {
      for (let pose = 0; pose < POSES; pose++) {
        yield
        built.poses++
      }
      const cycle = (length: number) => Array.from({ length }, box)
      return { walk: cycle(original.gaits.walk), run: cycle(original.gaits.run), stand: box(), doze: box(), reach: box(), hang: box(), climbLeft: box(), climbRight: box() }
    },
  }
})

describe('crowd field', () => {
  const visit: SceneView = { kind: 'visit', stands: [[], []] }
  const figures = Array.from({ length: CROWD.size }, (_, index): Figure => ({ x: 90 + index, y: 0, z: 16, mode: 'rest' }))
  const crowd = { kind: 'crowd', pack: writePack(figures) } as SceneView
  let field: CrowdField

  beforeEach(() => {
    built.poses = 0
    field = new CrowdField({} as Cast)
  })

  const watch = (scene: SceneView | null, frames: number) => Array.from({ length: frames }, () => {
    const before = built.poses
    field.update(FRAME, scene, [])
    return { poses: built.poses - before, isVisible: field.mesh.visible }
  })

  it('builds nothing on other nights', () => {
    expect(watch(null, 200).every(({ poses, isVisible }) => poses === 0 && !isVisible)).toBe(true)
  })

  it('builds one pose a frame during the visit and is drawn once', () => {
    const frames = watch(visit, 200)
    expect(built.poses).toBe(POSES * 3)
    expect(Math.max(...frames.map(({ poses }) => poses))).toBe(1)
    expect(frames.filter(({ isVisible }) => isVisible)).toHaveLength(1)
    expect(frames.at(-1)!.isVisible).toBe(false)
  })

  it.each([['the whole visit', 200], ['half the visit', 7], ['no visit', 0]])('shows everybody after %s', (_, frames) => {
    watch(visit, frames)
    const [first] = watch(crowd, 1)
    expect(first!.isVisible).toBe(true)
    expect(built.poses).toBe(POSES * 3)
    const matrix = new THREE.Matrix4()
    const box = new THREE.Box3()
    for (let index = 0; index < CROWD.size; index++) {
      field.mesh.getMatrixAt(index, matrix)
      expect(matrix.elements[12]).toBeCloseTo(90 + index, 0)
      expect(field.mesh.getBoundingBoxAt(field.mesh.getGeometryIdAt(index), box)!.isEmpty()).toBe(false)
      expect(box.max.y - box.min.y).toBeCloseTo(1)
    }
  })
})

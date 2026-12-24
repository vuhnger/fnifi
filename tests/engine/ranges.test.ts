import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { drawInRanges } from '../../src/render/engine/ranges.ts'

const box = new THREE.BoxGeometry()
const ball = new THREE.SphereGeometry(0.5)
const BOX = box.index!.count
const BALL = ball.index!.count

function createBatch(shapes: THREE.BufferGeometry[], hidden: number[], fixedCount: number) {
  const sum = (count: (shape: THREE.BufferGeometry) => number) => shapes.reduce((total, shape) => total + count(shape), 0)
  const batch = new THREE.BatchedMesh(shapes.length, sum(({ attributes }) => attributes.position.count), sum(({ index }) => index!.count), new THREE.MeshBasicMaterial())
  shapes.forEach((shape, i) => batch.setVisibleAt(batch.addInstance(batch.addGeometry(shape)), !hidden.includes(i)))
  drawInRanges(batch, fixedCount)
  return batch
}

function prepare(batch: THREE.BatchedMesh) {
  const camera = new THREE.PerspectiveCamera()
  camera.position.z = 5
  camera.updateMatrixWorld()
  batch.onBeforeShadow({} as THREE.WebGLRenderer, null!, camera, camera, batch.geometry, batch.material as THREE.Material, null!)
  return (batch as unknown as Record<string, THREE.DataTexture>)._indirectTexture!.version
}

function listDraws(shapes: THREE.BufferGeometry[], hidden: number[], fixedCount = shapes.length) {
  const batch = createBatch(shapes, hidden, fixedCount)
  prepare(batch)
  const { _multiDrawStarts, _multiDrawCounts, _multiDrawCount, _multiDrawBytesPerElement, _indirectTexture } = batch as unknown as Record<string, never>
  const ids = (_indirectTexture as THREE.DataTexture).image.data as Uint32Array
  return Array.from({ length: _multiDrawCount }, (_, i) => ({ id: ids[i], start: _multiDrawStarts[i]! / _multiDrawBytesPerElement, count: _multiDrawCounts[i] }))
}

describe('drawInRanges', () => {
  it('draws neighbours in the index buffer at once', () => {
    expect(listDraws([box, box, box], [])).toEqual([{ id: 0, start: 0, count: 3 * BOX }])
  })

  it('draws across a small hidden piece but stops at a large one', () => {
    expect(listDraws([box, box, box, ball, box], [1, 3])).toEqual([
      { id: 0, start: 0, count: 3 * BOX },
      { id: 0, start: 3 * BOX + BALL, count: BOX },
    ])
  })

  it('draws every piece that can move by itself', () => {
    expect(listDraws([box, box, box, box], [], 2).map(({ id, count }) => [id, count])).toEqual([[0, 2 * BOX], [2, BOX], [3, BOX]])
  })

  it('sends the list of pieces only when it has changed', () => {
    const batch = createBatch([box, ball, box], [], 1)
    const first = prepare(batch)
    expect(first).toBeGreaterThan(0)
    expect(prepare(batch)).toBe(first)
    batch.setVisibleAt(1, false)
    const second = prepare(batch)
    expect(second).toBeGreaterThan(first)
    batch.setVisibleAt(1, true)
    expect(prepare(batch)).toBeGreaterThan(second)
  })

  it('sends nothing new when other fixed pieces come into view', () => {
    const batch = createBatch([box, ball, box], [2], 3)
    const first = prepare(batch)
    batch.setVisibleAt(2, true)
    expect(prepare(batch)).toBe(first)
  })

  it('sends the list again when a short one has replaced the end of a long one', () => {
    const batch = createBatch([box, ball, box, ball], [], 0)
    const show = (visible: number[]) => {
      for (const id of [0, 1, 2, 3]) batch.setVisibleAt(id, visible.includes(id))
      return prepare(batch)
    }
    show([1, 2, 3])
    const short = show([0])
    expect(show([0, 2, 3])).toBeGreaterThan(short)
  })
})

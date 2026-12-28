import * as THREE from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { type Label, copyName, createLabel } from '../../src/render/player/label.ts'

const TALLEST_FIGURE = 1.94
const LETTERS = { top: 35 / 48, bottom: 14 / 48 }
const screens = { potato: 324, slow: 162, laptop: 1080 }

beforeAll(() => {
  const context = { fillText: () => undefined, strokeText: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  return () => vi.unstubAllGlobals()
})

function show(label: Label, distance: number, pixels: number) {
  const camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.05, 220)
  camera.position.set(0, 1.62, distance)
  camera.updateMatrixWorld()
  const renderer = { getDrawingBufferSize: (size: THREE.Vector2) => size.set((pixels * 16) / 9, pixels) } as unknown as THREE.WebGLRenderer
  label.updateMatrixWorld()
  label.onBeforeRender(renderer, new THREE.Scene(), camera, label.geometry, label.material, new THREE.Group())
  const getHeight = (share: number) => label.position.y + (share - label.center.y) * label.scale.y
  const [top, bottom] = [LETTERS.top, LETTERS.bottom].map((share) => new THREE.Vector3(0, getHeight(share), 0).project(camera).y)
  return { letters: ((top - bottom) * pixels) / 2, lowest: getHeight(LETTERS.bottom), highest: getHeight(LETTERS.top) }
}

describe('a name above a head', () => {
  const names = { 'a teammate and the possessed player': () => createLabel('Omdi'), 'a lookalike': () => copyName(createLabel('Omid')) }

  describe.each(Object.entries(names))('of %s', (_, create) => {
    it.each(Object.entries(screens).flatMap(([screen, pixels]) => [2, 6, 10].map((distance) => ({ screen, pixels, distance }))))('has letters tall enough to read at $distance m on a $screen screen', ({ pixels, distance }) => {
      expect(show(create(), distance, pixels).letters).toBeGreaterThan(8)
    })

    it.each([1, 3, 6, 10, 30])('stays clear of the tallest figure at %d m', (distance) => {
      expect(show(create(), distance, screens.potato).lowest).toBeGreaterThan(TALLEST_FIGURE)
    })
  })

  it('stops growing far away', () => expect(show(createLabel('Omdi'), 30, screens.potato).letters).toBeLessThan(show(createLabel('Omdi'), 12, screens.potato).letters))

  it.each([1, 6, 10])('stays below what they shout at %d m', (distance) => {
    expect(show(createLabel('Omid'), distance, screens.potato).highest).toBeLessThan(show(createLabel('Here', 2.24, 1.7), distance, screens.potato).lowest)
  })
})

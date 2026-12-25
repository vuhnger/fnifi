import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Gaze } from '../../src/game/player/gaze.ts'

const STEP = 1 / 30
const screen = new THREE.Object3D()
screen.position.set(1.5, 1.6, -6)
screen.scale.set(2.9, 1.14, 1)

function stare(gaze: Gaze, seconds: number, isDrawn: boolean) {
  const camera = new THREE.PerspectiveCamera(74, 16 / 9)
  camera.position.y = 1.2
  for (let time = 0; time < seconds; time += STEP) {
    camera.rotation.set(0, 0, 0)
    gaze.update(STEP, camera, screen, isDrawn)
  }
  const wanted = screen.position.clone().sub(camera.position).normalize()
  return camera.getWorldDirection(new THREE.Vector3()).angleTo(wanted)
}

describe('the gaze', () => {
  it('is drawn in until the screen fills most of the picture', () => {
    const gaze = new Gaze()
    const before = stare(gaze, STEP, false)
    expect(gaze.zoom).toBe(0)
    expect(stare(gaze, 10, true)).toBeLessThan(before * 0.3)
    expect(gaze.zoom).toBeGreaterThan(1.5)
  })

  it('lets go within a second and a half when the player looks away or gets up', () => {
    const gaze = new Gaze()
    stare(gaze, 10, true)
    stare(gaze, 1.5, false)
    expect(gaze.zoom).toBe(0)
  })
})

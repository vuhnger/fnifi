import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { FLOOR_HEIGHT, floors } from '../../shared/map/building.ts'
import { wrongnessOf } from '../../shared/oddities/distortion.ts'
import { LAST_NIGHT } from '../../shared/game/rules.ts'
import { Groans, swellAt } from '../../src/audio/monster/groans.ts'
import type { OneShotName } from '../../src/audio/engine/synth.ts'
import { cutAtKnots } from '../../src/render/map/cut.ts'
import { bend, displacementAt, followEye, KNOT_SPACING, SLANT } from '../../src/render/engine/displacement.ts'
import { thin } from '../../src/render/engine/thin.ts'

const NIGHT_SECONDS = 600
const nights = Array.from({ length: LAST_NIGHT }, (_, index) => index + 1)
const places = floors.flatMap((floor) => Array.from({ length: 28 * 12 }, (_, index) => new THREE.Vector3(-30 + (index % 28) * 6, floor * FLOOR_HEIGHT + 1.6, -30 + Math.floor(index / 28) * 6)))
const shiftAt = (place: THREE.Vector3) => displacementAt(place, new THREE.Vector3())
const meanShift = () => {
  const middle = shiftAt(new THREE.Vector3(60, 1.6, 8))
  return places.reduce((sum, place) => sum + shiftAt(place).sub(middle).length(), 0) / places.length
}

afterEach(() => bend(0, 0, false))

describe('how wrong a night is', () => {
  it('leaves the first night alone and grows every night after it', () => {
    const amounts = nights.map(wrongnessOf)
    expect(amounts[0]).toBe(0)
    amounts.slice(1).forEach((amount, index) => expect(amount).toBeGreaterThan(amounts[index]! + 0.1))
  })

  it('bends the building further every night', () => {
    const means = nights.map((night) => {
      bend(wrongnessOf(night), 0, false)
      return meanShift()
    })
    expect(means[0]).toBe(0)
    means.slice(1).forEach((mean, index) => expect(mean).toBeGreaterThan(means[index]! * 1.1))
  })
})

describe('the bent building', () => {
  it.each(['basic', 'lambert', 'phong', 'standard', 'physical'] as const)('bends a %s surface, so that nothing drifts away from the wall it hangs on', (name) => {
    const { uniforms, vertexShader } = THREE.ShaderLib[name]
    expect(Object.keys(uniforms)).toContain('displacements')
    expect(vertexShader).toContain('displace((modelMatrix * site).xyz)')
  })

  it('never folds, even in the middle of a swell on the last night', () => {
    for (const swell of [-1, 1]) {
      bend(wrongnessOf(LAST_NIGHT), 3, false, swell)
      for (const place of places) {
        for (const step of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)]) {
          const kept = shiftAt(place.clone().add(step)).sub(shiftAt(place)).dot(step) + 1
          expect(kept).toBeGreaterThan(0.3)
        }
      }
    }
  })

  it('keeps still in calm mode', () => {
    const place = new THREE.Vector3(100, 5, 12)
    bend(1, 1, true, 0)
    const before = shiftAt(place)
    bend(1, 4, true, 1)
    expect(shiftAt(place)).toEqual(before)
  })
})

describe('the eye', () => {
  it('is moved once per picture, by the camera that takes it, in every copy of a material', () => {
    const shadowMap = { render: () => undefined }
    followEye(shadowMap)
    const { eyeShift } = THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms)
    const look = (x: number, wrongness: number) => {
      const camera = new THREE.PerspectiveCamera()
      camera.position.set(x, 1.6, 4)
      camera.updateMatrixWorld()
      bend(wrongness, 0, false)
      ;(shadowMap.render as THREE.WebGLShadowMap['render'])([], new THREE.Scene(), camera)
      return new THREE.Vector4().copy(eyeShift!.value)
    }
    for (const x of [10, 70]) {
      const { x: shift, w } = look(x, 1)
      expect(shift).toBeCloseTo(shiftAt(new THREE.Vector3(x, 1.6, 4)).x)
      expect(w).toBeGreaterThan(0)
    }
    expect(look(70, 0).length()).toBe(0)
  })
})

describe('cutting', () => {
  const wall = () => new THREE.BoxGeometry(60, 3.2, 0.2).translate(50, 1.6, 9)
  const areaOf = ({ index, attributes: { position } }: THREE.BufferGeometry) => {
    const triangle = new THREE.Triangle()
    let area = 0
    for (let first = 0; first < index!.count; first += 3) area += triangle.setFromAttributeAndIndices(position!, index!.getX(first), index!.getX(first + 1), index!.getX(first + 2)).getArea()
    return area
  }

  it('keeps the surface and its attributes whole', () => {
    const whole = wall()
    const cut = cutAtKnots(whole, 2)
    expect(cut.index!.count).toBeGreaterThan(whole.index!.count)
    expect(areaOf(cut)).toBeCloseTo(areaOf(whole), 2)
    expect(Object.keys(cut.attributes)).toEqual(Object.keys(whole.attributes))
    for (const { count } of Object.values(cut.attributes)) expect(count).toBe(cut.attributes.position!.count)
  })

  it('leaves no triangle across a knot, so that its middle bends with its corners', () => {
    const { index, attributes: { position } } = cutAtKnots(wall(), 2)
    for (let first = 0; first < index!.count; first += 3) {
      const cells = [0, 1, 2].map((corner) => {
        const vertex = index!.getX(first + corner)
        return (position!.getX(vertex) + SLANT * position!.getY(vertex)) / KNOT_SPACING
      })
      expect(Math.max(...cells)).toBeLessThanOrEqual(Math.floor(Math.min(...cells) + 0.01) + 1.01)
    }
  })

  it('leaves short pieces as they are', () => {
    const box = new THREE.BoxGeometry(0.5, 0.5, 0.5)
    expect(cutAtKnots(box, 2)).toBe(box)
  })
})

describe('thinning', () => {
  it('drops detail smaller than the grid and keeps the size', () => {
    const part = { geometry: new THREE.SphereGeometry(1, 48, 32), material: new THREE.MeshStandardMaterial(), matrix: new THREE.Matrix4() }
    const { geometry } = thin(part, 0.3)
    expect(geometry.index!.count).toBeLessThan(part.geometry.index!.count / 2)
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y).toBeCloseTo(1, 1)
  })
})

describe('groans', () => {
  const listen = (night: number) => {
    const heard: OneShotName[] = []
    const groans = new Groans({ play: (name) => void heard.push(name) })
    for (let elapsed = 0; elapsed < NIGHT_SECONDS; elapsed += 0.25) groans.update(night, elapsed)
    return heard.length
  }

  it('come more often on later nights and never on the first', () => {
    expect(listen(1)).toBe(0)
    expect(listen(2)).toBeGreaterThan(0)
    expect(listen(5)).toBeGreaterThan(listen(2))
  })

  it('swell the building smoothly', () => {
    let previous = 0
    for (let elapsed = 0; elapsed < NIGHT_SECONDS; elapsed += 1 / 30) {
      const swell = swellAt(5, elapsed)
      expect(Math.abs(swell)).toBeLessThanOrEqual(1)
      expect(Math.abs(swell - previous)).toBeLessThan(0.1)
      previous = swell
    }
  })
})

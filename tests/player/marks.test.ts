import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { EYE_STANDING } from '../../shared/game/rules.ts'
import { heightAt } from '../../shared/map/building.ts'
import { pinMark } from '../../src/game/player/marks.ts'
import { describePin } from '../../src/ui/hud/markPins.ts'
import { LOBBY } from '../support/places.ts'

const camera = new THREE.PerspectiveCamera(75, 16 / 9)
camera.position.set(LOBBY.x, heightAt(LOBBY.floor, LOBBY.x, LOBBY.z) + EYE_STANDING, LOBBY.z)
camera.lookAt(LOBBY.x, camera.position.y, LOBBY.z + 5)
camera.updateMatrixWorld()
const pin = (east: number, south: number, floor = LOBBY.floor as number) => pinMark(camera, LOBBY, { floor, x: LOBBY.x + east, z: LOBBY.z + south, player: 'p0', since: 0 })

describe('a pin on a mark', () => {
  it('stands on the place when it is ahead', () => {
    const { x, y, isAhead, distance } = pin(0, 6)
    expect(x).toBeCloseTo(0)
    expect(y).toBeLessThan(0)
    expect([isAhead, distance]).toEqual([true, 6])
  })

  it.each([
    ['to the left', 9, 0.5, -1],
    ['to the right', -9, 0.5, 1],
    ['behind on the left', 4, -5, -1],
    ['behind on the right', -4, -5, 1],
  ])('stays on the edge of the screen %s', (_, east, south, side) => {
    const { x, y, isAhead } = pin(east, south)
    expect(isAhead).toBe(false)
    expect(Math.sign(x)).toBe(side)
    expect(Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.56)).toBeCloseTo(1)
  })

  it('stays clear of the task card straight behind and high above', () => {
    for (const { y } of [pin(0, -5), pin(0, 1, 2)]) expect(Math.abs(y)).toBeLessThanOrEqual(0.5601)
  })

  it('tells how far it is, or which floor', () => {
    expect(describePin(pin(0, 5.2), LOBBY)).toContain('6 m')
    expect(describePin(pin(0, 5.2, 2), LOBBY)).toContain('2 floors up')
  })
})

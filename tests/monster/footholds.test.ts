import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Footholds, getGroup } from '../../src/render/monster/forms/footholds.ts'

const STEP = 1 / 60
const homes = [1, 0.4, -0.3, -0.9].flatMap((z) => [-0.9, 0.9].map((x) => ({ x, z, isHand: false })))
const start = new THREE.Vector3(60, 0, 16)
const upright = new THREE.Quaternion()

function walk(speed: number, seconds: number, each: (spots: THREE.Vector3[], swings: number[]) => void) {
  const feet = new Footholds(homes, { stride: [0.5, 1.15], swing: [0.2, 0.085], lift: 0.3 })
  const body = start.clone()
  for (let time = 0; time < seconds; time += STEP) {
    feet.update(STEP, body, upright)
    const spots = homes.map(() => new THREE.Vector3())
    each(spots, spots.map((spot, i) => feet.hold(i, spot, new THREE.Vector3())))
    body.x += speed * STEP
  }
}

describe('footholds', () => {
  it('leave a planted foot where it stands while the body moves on', () => {
    let before: { spots: THREE.Vector3[]; swings: number[] } | null = null
    let planted = 0
    walk(1.5, 3, (spots, swings) => {
      spots.forEach((spot, i) => {
        if (swings[i] < 1 || before?.swings[i] !== 1) return
        planted++
        expect(spot.distanceTo(before.spots[i])).toBeLessThan(1e-6)
      })
      before = { spots, swings }
    })
    expect(planted).toBeGreaterThan(100)
  })

  it('stand still when the body does', () => {
    walk(0, 1, (_, swings) => expect(swings.every((swing) => swing === 1)).toBe(true))
  })

  it('swing mostly one group of four at a time, and both groups take turns', () => {
    const lifted = [0, 0]
    let shared = 0
    let moving = 0
    walk(1.5, 4, (_, swings) => {
      const groups = [0, 1].map((group) => swings.some((swing, i) => swing < 0.7 && getGroup(i) === group))
      groups.forEach((isLifted, group) => { if (isLifted) lifted[group]++ })
      if (groups.some(Boolean)) moving++
      if (groups.every(Boolean)) shared++
    })
    expect(Math.min(...lifted)).toBeGreaterThan(20)
    expect(shared / moving).toBeLessThan(0.25)
  })

  it('hold on to the wall in front of a body that hangs on it', () => {
    const feet = new Footholds(homes, { stride: [0.5, 1.15], swing: [0.2, 0.085], lift: 0.3 })
    const onWall = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1))
    feet.update(STEP, new THREE.Vector3(66, 1.6, 13.44), onWall)
    homes.forEach((_, i) => {
      const [spot, normal] = [new THREE.Vector3(), new THREE.Vector3()]
      feet.hold(i, spot, normal)
      expect(spot.z).toBeCloseTo(13.44, 1)
      expect(normal.z).toBeCloseTo(1, 5)
    })
  })
})

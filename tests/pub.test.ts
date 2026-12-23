import { describe, expect, it } from 'vitest'
import { START, doors, heightAt, roomById } from '../shared/building.ts'
import { lockers, props } from '../shared/furniture.ts'
import { findPath } from '../shared/nav.ts'
import { STAGE, STAGE_HEIGHT, pubChairs, pubFixtures, pubLockers, pubPosts, pubSpots, pubTables } from '../shared/pub.ts'
import { itemSpots } from '../shared/rules.ts'
import { mountsIn } from '../shared/sites.ts'

const start = { ...START }
const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
const distanceTo = (target: { x: number; z: number }) => {
  const end = findPath(start, { floor: -1, x: target.x, z: target.z })?.at(-1)
  return end ? near(end, target) : Infinity
}

describe('pub', () => {
  it('places everything it plans', () => {
    const placed = (model: string) => props.filter((prop) => prop.room === 'escape' && prop.model === model).length
    expect(placed('fixture')).toBe(pubFixtures.length + 2)
    expect(placed('pubTable')).toBe(pubTables.length)
    expect(placed('shellChair')).toBe(pubChairs.length)
    expect(placed('post')).toBe(pubPosts.length)
  })

  it('keeps every bottle spot within reach', () => {
    for (const spot of pubSpots) {
      expect(itemSpots.some((item) => item.floor === -1 && near(item, spot) < 0.01), JSON.stringify(spot)).toBe(true)
      expect(distanceTo(spot), JSON.stringify(spot)).toBeLessThan(1.5)
    }
  })

  it('keeps every hiding place within reach', () => {
    for (const planned of pubLockers) {
      expect(lockers.some((locker) => locker.floor === -1 && near(locker, planned) < 0.01), JSON.stringify(planned)).toBe(true)
      expect(distanceTo(planned), JSON.stringify(planned)).toBeLessThan(1.7)
    }
  })

  it('keeps every door around it open to walk through', () => {
    const around = doors.filter(({ rooms }) => rooms.includes('escape') || rooms.includes('escapeToilets') || rooms.includes('beerStore'))
    expect(around.length).toBeGreaterThanOrEqual(3)
    for (const { x, z, alongX } of around) {
      for (const side of [-0.6, 0.6]) expect(distanceTo(alongX ? { x, z: z + side } : { x: x + side, z }), `${x},${z}`).toBeLessThan(0.5)
    }
  })

  it('never hides a puzzle behind the bar, the screen or the stage door', () => {
    const mounts = mountsIn(roomById(-1, 'escape'))
    expect(mounts.length).toBeGreaterThan(0)
    for (const { x, z } of mounts) {
      for (const { area } of pubFixtures) expect(x > area.x0 - 0.1 && x < area.x1 + 0.1 && z > area.z0 - 0.1 && z < area.z1 + 0.1, `${x},${z}`).toBe(false)
      expect(z < -13 && x > 108.8 && x < 115.6, `${x},${z}`).toBe(false)
    }
  })

  it('raises whoever stands on the stage', () => {
    const middle = { x: (STAGE.x0 + STAGE.x1) / 2, z: (STAGE.z0 + STAGE.z1) / 2 }
    expect(heightAt(-1, middle.x, middle.z) - heightAt(-1, middle.x, STAGE.z1 + 0.5)).toBeCloseTo(STAGE_HEIGHT)
    expect(distanceTo(middle)).toBeLessThan(0.5)
  })
})

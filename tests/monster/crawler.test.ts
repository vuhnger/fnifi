import { describe, expect, it } from 'vitest'
import { doors, heightAt, roomAt, stairAt } from '../../shared/map/building.ts'
import { bodyOn, findCrawlway, roundCorners, standOn } from '../../shared/map/crawlways.ts'
import { doorAt } from '../../shared/map/grid.ts'
import { findPath } from '../../shared/map/nav.ts'
import { type Side, facings, strike } from '../../shared/map/surfaces.ts'
import type { Body } from '../../shared/map/world.ts'
import { Crawler, ROAMING, measureCling, landingUnder, getSpot } from '../../shared/monster/crawler.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { MonsterView } from '../../shared/game/state.ts'

const STEP = 0.05
const HALF_STEP = 0.2
const walls = { up: 2, down: 1.2, wall: 1 }
const HALL: Body = { floor: 0, x: 60, z: 16 }
const FAR_HALL: Body = { floor: 0, x: 76, z: 16 }
const ATRIUM: Body = { floor: 0, x: 92, z: 8 }
const GALLERY: Body = { floor: 1, x: 92, z: 13.5 }
const NIGHT_SEEDS = [1, 2, 3, 4]

const wayBetween = (from: Body, to: Body, options = {}) => findCrawlway(standOn(from), findPath(from, to, { canScale: true })!, walls, options)
const spotAt = (view: MonsterView) => getSpot(view, view.cling)

function prowl(night: number, seeds: readonly number[], seconds: number, each: (after: MonsterView, before: MonsterView, sim: Simulation) => void) {
  for (const seed of seeds) {
    const sim = new Simulation(seed)
    sim.addPlayer('a', 'Ada')!.status = 'hidden'
    sim.startNight(night)
    sim.players.get('a')!.status = 'hidden'
    let before = sim.monster.view()
    for (let time = 0; time < seconds && sim.phase === 'playing'; time += STEP) {
      sim.update(STEP)
      const hasWarped = sim.drain().some(({ type }) => type === 'warp')
      const after = sim.monster.view()
      if (after.form === 'spider' && before.form === 'spider' && !hasWarped) each(after, before, sim)
      before = after
    }
  }
}

describe('a crawlway', () => {
  it('has something solid within half a step all the way', () => {
    const { perches } = wayBetween(HALL, FAR_HALL)!
    expect(new Set(perches.map(({ side }) => side)).size).toBeGreaterThan(1)
    for (const { x, y, z, side } of perches) {
      const [dx, dy, dz] = facings[side]
      const isHeld = (aside: number, along: number) => strike({ x: x + dx * 0.05 + (dx ? 0 : aside), y: y + dy * 0.05 + (dy ? 0 : dx ? aside : along), z: z + dz * 0.05 + (dz ? 0 : along) }, { x: -dx, y: -dy, z: -dz }, 0.2) !== null
      expect([[0, 0], [HALF_STEP, 0], [-HALF_STEP, 0], [0, HALF_STEP], [0, -HALF_STEP]].some(([aside, along]) => isHeld(aside, along))).toBe(true)
    }
  })

  it.each([[ATRIUM, GALLERY], [GALLERY, ATRIUM]])('goes between the floors over the wall of an open hall', (from, to) => {
    const { perches } = wayBetween(from, to)!
    expect(perches.at(-1)!.y).toBeCloseTo(to.floor * 4, 1)
    expect(perches.some(({ side }) => side !== 'up' && side !== 'down')).toBe(true)
    expect(perches.some(({ x, z }) => stairAt(0, x, z))).toBe(false)
  })

  it.each([
    ['under the lower stairs', { floor: 0, x: 117.7, z: 17.1 }, { floor: 0, x: 109.3, z: 15.1 }],
    ['past the lower stairs', { floor: 0, x: 118.9, z: 17.5 }, { floor: 0, x: 104.9, z: 16.7 }],
    ['up beside the upper stairs', { floor: 0, x: 93.7, z: 16.3 }, { floor: 1, x: 108.1, z: 18.7 }],
    ['down beside the upper stairs', { floor: 1, x: 108.1, z: 18.7 }, { floor: 0, x: 93.7, z: 16.3 }],
  ])('goes around what is solid %s', (_, from: Body, to: Body) => {
    for (const mood of ROAMING) {
      const crawler = new Crawler()
      crawler.mood = mood
      let spot = getSpot(from, 0)
      expect(crawler.plan(spot, findPath(from, to, { canScale: true })!, 0, {})).toBe(true)
      while (crawler.finish() === null) {
        spot = crawler.advance(spot, 0.1)
        const shown = getSpot(bodyOn(spot), measureCling(spot, crawler.side))
        expect(Math.abs(shown.y - spot.y)).toBeLessThan(0.3)
      }
    }
  })

  it('does not cut the corner of the stairs, however little is cut', () => {
    const next = { x: 116.1, y: 2.6, z: 17.8, side: 'north' as const, door: -1 }
    const [corner, end] = roundCorners({ x: 116.3, y: 2.6, z: 17.9, side: 'east' }, [next])
    expect(corner).toMatchObject({ x: 116.3, y: 2.6, z: 17.8, side: 'east' })
    expect(end).toEqual(next)
  })

  it('keeps out of doors that are locked', () => {
    const door = doors.find(({ floor, kind, x, z }) => floor === 0 && kind === 'single' && findPath(HALL, { floor, x, z }) !== null)!
    const [before, after] = door.alongX ? [{ floor: 0, x: door.x, z: door.z - 1.5 }, { floor: 0, x: door.x, z: door.z + 1.5 }] : [{ floor: 0, x: door.x - 1.5, z: door.z }, { floor: 0, x: door.x + 1.5, z: door.z }]
    const path = findPath(before, after)!
    const passed = findCrawlway(standOn(before), path, walls)!.perches.map((perch) => perch.door)
    expect(passed).toContain(door.id)
    const around = findCrawlway(standOn(before), path, walls, { doorPenalty: (id) => (id === door.id ? Infinity : 0) })
    expect(around?.perches.map((perch) => perch.door) ?? []).not.toContain(door.id)
  })
})

describe('a spider', () => {
  it('walks on floors, walls and ceilings from his first night, and never lets go of the building', { timeout: 120_000 }, () => {
    const used = new Set<Side>()
    let aloft = 0
    let total = 0
    prowl(2, NIGHT_SEEDS, 300, (after, before) => {
      const [here, there] = [spotAt(after), spotAt(before)]
      expect(Math.hypot(here.x - there.x, here.y - there.y, here.z - there.z)).toBeLessThan(0.8)
      expect(after.riding).toBe(false)
      total++
      used.add(after.side!)
      if (after.side !== 'up') aloft++
    })
    expect(used).toEqual(new Set(Object.keys(facings)))
    expect(aloft / total).toBeGreaterThan(0.2)
    expect(aloft / total).toBeLessThan(0.8)
  })

  it('changes floors away from the stairs when he hears something on another floor', { timeout: 120_000 }, () => {
    let climbs = 0
    prowl(3, [1, 2, 5, 6, 7, 8], 300, (after, before, sim) => {
      sim.monster.hear(after.floor === GALLERY.floor ? ATRIUM : GALLERY, 1000)
      if (after.floor !== before.floor && !stairAt(after.floor, after.x, after.z) && !stairAt(before.floor, before.x, before.z)) climbs++
    })
    expect(climbs).toBeGreaterThan(0)
  })

  it('goes under the lintel of a doorway', { timeout: 120_000 }, () => {
    let doorways = 0
    prowl(2, NIGHT_SEEDS, 300, (after) => {
      if (doorAt(after) < 0 || spotAt(after).y - heightAt(after.floor, after.x, after.z) > 3) return
      doorways++
    })
    expect(doorways).toBeGreaterThan(0)
  })

  it('falls all the way from the ceiling when he can crawl no further, without a glimpse of the floor first', { timeout: 60_000 }, () => {
    const heights: number[] = []
    prowl(2, NIGHT_SEEDS, 300, (after, _before, sim) => {
      if (heights.length === 0 && after.side === 'down' && after.state === 'patrol') Object.assign(sim.monster, { walkingLeft: 1 })
      else if (heights.length === 0) return
      if (heights.length < 12) heights.push(after.cling)
    })
    const landed = heights.findIndex((height) => height <= 0)
    expect(heights[0]).toBeGreaterThan(2)
    expect(landed).toBeGreaterThan(2)
    expect(heights.slice(0, landed)).toEqual(heights.slice(0, landed).toSorted((a, b) => b - a))
  })

  it('falls through an open hall onto the floor below', () => {
    const { body, fall } = landingUnder({ floor: 1, x: 92, z: 8 }, 1.5)
    expect(roomAt(1, 92, 8)?.kind).toBe('void')
    expect(body).toEqual({ floor: 0, x: 92, z: 8 })
    expect(fall).toBeCloseTo(5.5)
  })
})

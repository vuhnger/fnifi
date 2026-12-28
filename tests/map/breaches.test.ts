import { describe, expect, it } from 'vitest'
import { chooseLocks, isWalledUp } from '../../shared/map/breaches.ts'
import { START, breaches, doors, passages, rooms } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { isOpenOn, createRegion } from '../../shared/map/nav.ts'
import { itemSpots, PLAYER_RADIUS, EYE_STANDING } from '../../shared/game/rules.ts'
import { mountsIn, standAt } from '../../shared/objectives/sites.ts'
import { World } from '../../shared/map/world.ts'
import { nights } from '../support/nights.ts'

const SEEDS = Array.from({ length: 12 }, (_, index) => index * 7919 + 1)

function worldOn(seed: number, night: number) {
  const world = new World()
  const locked = chooseLocks(seed, night)
  world.sync({ doors: locked.map((isLocked, id) => !isLocked && id >= doors.length), locked, shutters: [] })
  return world
}

const besides = ({ floor, x, z, alongX }: (typeof passages)[number]) => [-1, 1].map((side) => ({ floor, x: x + (alongX ? 0 : side), z: z + (alongX ? side : 0) }))

describe('breaches', () => {
  it('leave the first night as the real building', () => {
    for (const seed of SEEDS) expect(chooseLocks(seed, 1)).toEqual(passages.map(({ opensNight }) => opensNight > 1))
  })

  it('pile up from night to night and differ between games', () => {
    for (const seed of SEEDS) {
      const open = nights.map((night) => breaches.filter(({ id }) => !chooseLocks(seed, night)[id]))
      open.slice(1).forEach((later, index) => {
        expect(later.length).toBeGreaterThan(Math.min(open[index]!.length, breaches.length - 1))
        expect(later).toEqual(expect.arrayContaining(open[index]!))
      })
    }
    expect(new Set(SEEDS.map((seed) => chooseLocks(seed, 2).join())).size).toBeGreaterThan(4)
  })

  it.each(nights)('keep every place in reach on night %i', (night) => {
    const places = [...lockers, ...itemSpots, ...rooms.flatMap((room) => mountsIn(room).map(standAt))].filter((place) => isOpenOn(night, place))
    for (const seed of SEEDS) {
      const { doorLocked } = worldOn(seed, night)
      const isReached = createRegion(START, { doorPenalty: (door) => (doorLocked[door] ? Infinity : 0) })
      expect(places.filter((place) => !isReached(place)), `seed ${seed}`).toEqual([])
    }
  })

  it('stop feet and eyes exactly where the wall is drawn', () => {
    for (const night of [1, 6]) {
      const world = worldOn(1, night)
      for (const breach of breaches) {
        const [from, to] = besides(breach)
        expect([from, to].every((side) => isWalkable(side!))).toBe(true)
        const walked = world.move(from!, to!.x - from!.x, to!.z - from!.z, PLAYER_RADIUS)
        const isThrough = Math.hypot(walked.x - to!.x, walked.z - to!.z) < 0.1
        expect([isThrough, world.clear(breach.floor, from!, to!, EYE_STANDING)]).toEqual([night === 6, night === 6])
        if (breach.walledDoor !== null) expect(isWalledUp(world, breach.walledDoor)).toBe(night === 6)
      }
    }
  })

  it('only wall up plain doors of rooms that have no other way in', () => {
    for (const { walledDoor, rooms: ends, floor } of breaches) {
      if (walledDoor === null) continue
      const door = doors[walledDoor]!
      const waysInto = (room: string) => doors.filter((other) => other.floor === floor && other.rooms.includes(room))
      expect(door.kind).toBe('single')
      expect(ends.map(waysInto)).toContainEqual([door])
    }
  })
})

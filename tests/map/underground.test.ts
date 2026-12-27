import { describe, expect, it } from 'vitest'
import { START, bounds, descents, doors, heightAt, isSolid, isUnderground, isUndergroundRoom, rooms } from '../../shared/map/building.ts'
import { lockers, props } from '../../shared/map/furniture/furniture.ts'
import { type PathCost, isWalkable } from '../../shared/map/grid.ts'
import { findPath, isOpenOn, regionFrom } from '../../shared/map/nav.ts'
import { UNDERGROUND, mirrored } from '../../shared/map/underground.ts'
import { LAST_NIGHT } from '../../shared/game/nights.ts'
import { itemSpots } from '../../shared/game/rules.ts'
import { STAGE, STAGE_HEIGHT } from '../../shared/map/pub.ts'
import { corners } from '../../shared/oddities/lookalike.ts'
import { mountsIn, roomsFor, siteRooms } from '../../shared/objectives/sites.ts'
import type { SiteKind } from '../../shared/game/state.ts'
import { destinations } from '../../shared/monster/walker.ts'
import { dumpsters } from '../../shared/objects/dumpsters.ts'

const halls = rooms.filter((room) => room.floor === UNDERGROUND && !isSolid(room))
const isOpenedBy = (night: number) => (door: number) => (doors[door] && doors[door].opensNight <= night ? 0 : Infinity)
const only = (way: number): PathCost => ({ doorPenalty: (door) => (!doors[door] || (descents.includes(door) && door !== way) ? Infinity : 0) })
const hall = { floor: UNDERGROUND, x: 45, z: 10.5 }

describe('the floor below Escape', () => {
  it('is as long as the building', () => {
    const areas = halls.flatMap(({ rects }) => rects)
    const reach = Math.max(...areas.map(({ x1 }) => x1)) - Math.min(...areas.map(({ x0 }) => x0))
    expect(reach).toBeGreaterThan((bounds.x1 - bounds.x0) * 0.9)
  })

  it('has four ways down, and each of them leads all the way', () => {
    expect(descents).toHaveLength(4)
    for (const way of descents) expect(findPath(START, hall, only(way)), String(way)).not.toBeNull()
    expect(findPath(START, hall, only(-1))).toBeNull()
  })

  it.each([[1, 0], [2, 3], [3, 4]])('on night %i opens %i of them', (night, count) => {
    expect(descents.filter((id) => doors[id]!.opensNight <= night)).toHaveLength(count)
    expect(isOpenOn(night, hall)).toBe(count > 0)
  })

  it('reaches every hall and every dumpster on the second night', () => {
    const isReached = regionFrom(START, { doorPenalty: isOpenedBy(2) })
    for (const room of halls) {
      const inside = Array.from({ length: 400 }, (_, i) => ({ floor: UNDERGROUND, x: room.rects[0]!.x0 + 0.5 + (i % 20) * 0.9, z: room.rects[0]!.z0 + 0.5 + Math.floor(i / 20) * 0.9 })).filter((spot) => isWalkable(spot))
      expect(inside.some(isReached), room.id).toBe(true)
    }
    expect(dumpsters.length).toBeGreaterThan(40)
    for (const spot of dumpsters) expect(isReached(spot)).toBe(true)
  })

  it('counts the stairs behind the doors as below, but nothing in front of them', () => {
    expect(isUnderground({ floor: -1, x: 125.5, z: -0.3 })).toBe(true)
    expect(isUnderground({ floor: -1, x: -6.3, z: 6.4 })).toBe(true)
    expect(isUnderground({ floor: -1, x: -4, z: 6.4 })).toBe(false)
    expect(isUnderground({ floor: -1, x: 111, z: -8 })).toBe(false)
  })

  it('keeps bottles, lockers, puzzles, monsters and the lookalike upstairs', () => {
    expect(itemSpots.some(isUnderground)).toBe(false)
    expect(lockers.some(isUnderground)).toBe(false)
    expect(corners.some(isUnderground)).toBe(false)
    expect(destinations.some(isUndergroundRoom)).toBe(false)
    for (const kind of Object.keys(siteRooms) as SiteKind[]) for (const room of roomsFor(kind, LAST_NIGHT)) expect(mountsIn(room).some(isUnderground), `${kind} in ${room.id}`).toBe(false)
  })

  it('is no shortcut for whoever takes the usual way', () => {
    const archive = { floor: -1, x: 60, z: 11.5 }
    const path = findPath(archive, { floor: -1, x: 111, z: -8 })!
    expect(path.some(isUnderground)).toBe(false)
    expect(findPath(START, hall)).toBeNull()
  })

  it('repeats the stage of Escape the other way round', () => {
    const middle = { x: mirrored((STAGE.x0 + STAGE.x1) / 2), z: (STAGE.z0 + STAGE.z1) / 2 }
    expect(heightAt(UNDERGROUND, middle.x, middle.z) - heightAt(UNDERGROUND, middle.x, STAGE.z1 + 0.5)).toBeCloseTo(STAGE_HEIGHT)
    const count = (room: string, model: string) => props.filter((prop) => prop.room === room && prop.model === model).length
    expect(count('mirror', 'pubTable')).toBe(count('escape', 'pubTable'))
    expect(count('mirror', 'shellChair')).toBe(count('escape', 'shellChair'))
  })
})

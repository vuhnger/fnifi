import { describe, expect, it } from 'vitest'
import { type Point, distance } from '../../shared/common/math.ts'
import { ACTION_REACH, PLAYER_RADIUS, SPEED } from '../../shared/game/rules.ts'
import { heightAt, isOutOfReach } from '../../shared/map/building.ts'
import { type Layout, Replica, findCell, findCenter, layOut } from '../../shared/map/replica.ts'
import { REPLICA_FLOOR } from '../../shared/map/terminals.ts'
import { World } from '../../shared/map/world.ts'

const seeds = Array.from({ length: 520 }, (_, seed) => seed * 7919)
const levelNumber = (index: number) => 1 + (index % 9)
const punchesOn = (level: number) => (level < 4 ? 4 : 7)
const drawAll = <T>(check: (layout: Layout, seed: number) => T) => seeds.map((seed, index) => check(layOut(seed, levelNumber(index), punchesOn(levelNumber(index))), seed))

function walk(replica: Replica, from: Point, to: Point, near: number) {
  const point = { ...from }
  for (let step = 0; step < 2500; step++) {
    if (distance(point, to) < near && replica.roomAt(point) === replica.roomAt(to)) return point
    const next = replica.next(point, to)
    if (!next) return null
    const away = distance(point, next)
    const stride = Math.min(away, SPEED.walk / 20)
    point.x += ((next.x - point.x) / away) * stride
    point.z += ((next.z - point.z) / away) * stride
    replica.keep(point, PLAYER_RADIUS)
  }
  return null
}

describe('every replica', () => {
  it('is one connected place where everything has a room of its own', () => {
    drawAll((layout, seed) => {
      const { cells, well, punches, terminal, reader, stairs, rooms } = layout
      const steps = new Replica(layout).countSteps(layout.arrival)
      expect(steps.filter((count, cell) => count === Infinity && cell !== well), `seed ${seed}`).toEqual([])
      expect(steps[well]).toBe(Infinity)
      expect(cells.length).toBe(layout.columns * layout.rows)
      expect(new Set([terminal, stairs, ...punches].map(({ room }) => room)).size).toBe(punches.length + 2)
      expect(reader.room).toBe(stairs.room)
      expect(rooms.filter(({ kind }) => kind === 'start' || kind === 'stairs')).toHaveLength(2)
    })
  })

  it('can be walked from the arrival to every machine and back home', () => {
    drawAll((layout, seed) => {
      const replica = new Replica(layout)
      let at: Point | null = layout.arrival
      for (const goal of [...layout.punches, layout.reader, layout.stairs, layout.terminal]) {
        at = at && walk(replica, at, goal, ACTION_REACH - 0.8)
        expect(at, `seed ${seed}`).not.toBeNull()
      }
    })
  })

  it('comes out the same for everybody with the same seed', () => {
    expect(layOut(41, 3, 5)).toEqual(layOut(41, 3, 5))
    expect(layOut(41, 3, 5)).not.toEqual(layOut(42, 3, 5))
  })

  it('grows with the level until it is full size', () => {
    const sizes = [1, 3, 7, 30].map((level) => layOut(5, level, 4).cells.length)
    expect(sizes[0]).toBeLessThan(sizes[1])
    expect(sizes[1]).toBeLessThan(sizes[2])
    expect(sizes[3]).toBe(sizes[2])
  })
})

describe('walking in a replica', () => {
  const layout = layOut(3, 5, 6)
  const world = new World()
  world.replica = new Replica(layout)

  it('never lets anyone through a wall or into the stairwell', () => {
    let body = { floor: REPLICA_FLOOR, ...layout.arrival }
    for (let step = 0; step < 6000; step++) {
      const angle = Math.floor(step / 45) * 2.4
      const before = findCell(layout, body)
      body = world.move(body, Math.sin(angle) * 0.25, Math.cos(angle) * 0.25, PLAYER_RADIUS)
      const after = findCell(layout, body)
      expect(after).not.toBe(layout.well)
      if (after !== before) expect(layout.links[before].some(({ to }) => to === after)).toBe(true)
    }
    expect(isOutOfReach(body)).toBe(true)
    expect(heightAt(body.floor, body.x, body.z)).toBe(heightAt(REPLICA_FLOOR, 0, 0))
  })

  it('keeps shut doors shut for feet, eyes and paths', () => {
    const door = layout.doorways.find(({ rooms }) => rooms.includes(0))!
    const side = door.alongX ? { x: 0, z: 1 } : { x: 1, z: 0 }
    const [near, far] = [-1, 1].map((sign) => ({ x: door.x + side.x * sign, z: door.z + side.z * sign }))
    const cross = () => world.move({ floor: REPLICA_FLOOR, ...near }, far.x - near.x, far.z - near.z, PLAYER_RADIUS)
    expect(distance(cross(), far)).toBeLessThan(0.05)
    expect(world.clear(REPLICA_FLOOR, near, far, 1.6)).toBe(true)
    const room = Math.max(...door.rooms)
    world.replica!.shutOnly([room])
    expect(distance(cross(), far)).toBeGreaterThan(0.9)
    expect(world.clear(REPLICA_FLOOR, near, far, 1.6)).toBe(false)
    const inside = findCenter(layout, layout.rooms[room].cells[0])
    expect(world.replica!.next(inside, layout.arrival)).toBeNull()
    world.replica!.shutOnly([])
  })
})

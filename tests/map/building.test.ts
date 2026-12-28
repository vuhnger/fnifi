import { describe, expect, it } from 'vitest'
import { EXIT, FLOOR_HEIGHT, MACHINES, MICROWAVE, NEST, START, descents, doors, heightAt, isSolid, isMachineOn, isUndergroundRoom, roomAt, rooms, stairMouth, stairs, walls } from '../../shared/map/building.ts'
import { hotTub, lockers, props, spots } from '../../shared/map/furniture/furniture.ts'
import { nearestCell } from '../../shared/map/grid.ts'
import { measureDistances, findPath, isOpenOn } from '../../shared/map/nav.ts'
import { getQuota } from '../../shared/game/nights.ts'
import { BREAKER, MAX_PLAYERS, itemSpots } from '../../shared/game/rules.ts'
import { distance } from '../../shared/common/math.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { onStair } from '../support/stairs.ts'

const start = { ...START }

describe('building', () => {
  it('has a revolving main entrance in a facade on both floors, with the exit right inside the lower one, which faces the square', () => {
    const entrances = walls.filter((wall) => wall.kind === 'entrance')
    expect(entrances.map((wall) => wall.floor)).toEqual([0, 1])
    for (const wall of entrances) {
      expect(wall.rooms.filter((id) => id === '')).toHaveLength(1)
      const blocking = props.filter(({ floor, collider }) => collider && floor === wall.floor && collider.x1 > wall.x1 && collider.x0 < wall.x2 && collider.z0 < wall.z1 + 1.2 && collider.z1 > wall.z1 - 1.2)
      expect(blocking.map(({ model }) => model)).toEqual([])
    }
    const [lower] = entrances
    expect(EXIT.x).toBeCloseTo((lower.x1 + lower.x2) / 2)
    expect(lower.rooms).toEqual(['corridor0', ''])
    expect(lower.z1 - EXIT.z).toBeCloseTo(0.1)
    expect(findPath(start, { floor: 0, x: EXIT.x, z: lower.z1 + 3 })?.at(-1)?.z ?? EXIT.z).toBeLessThan(lower.z1)
  })

  it('keeps enough bottle spots, all within reach of walkable floor', () => {
    expect(itemSpots.length).toBeGreaterThan(200)
    expect(getQuota(1, MAX_PLAYERS) * 1.7 + 8).toBeLessThan(itemSpots.length)
    const sample = itemSpots.filter((_, index) => index % 9 === 0)
    for (const spot of sample) {
      const end = findPath(start, spot)?.at(-1)
      expect(end && Math.hypot(end.x - spot.x, end.z - spot.z), JSON.stringify(spot)).toBeLessThan(1.5)
    }
  })

  it('reaches every locker, every bottle machine, the exit and the nest', () => {
    for (const target of [...lockers.filter((_, index) => index % 3 === 0), ...MACHINES, MICROWAVE, EXIT, NEST, BREAKER]) {
      const end = findPath(start, target)?.at(-1)
      expect(end, JSON.stringify(target)).toBeDefined()
      expect(Math.hypot(end!.x - target.x, end!.z - target.z)).toBeLessThan(1.7)
    }
  })

  it('has a bottle machine wherever one is promised', () => {
    const standing = props.filter(({ model }) => model === 'machine').map(({ floor, x, z, yaw }) => ({ floor, x, z, yaw }))
    expect(standing).toHaveLength(MACHINES.length)
    expect(standing).toEqual(expect.arrayContaining(MACHINES.map(({ floor, x, z, yaw }) => ({ floor, x, z, yaw }))))
  })

  it('turns on one machine in the master tower a night, further up until it is at the top', () => {
    const inTower = MACHINES.filter(({ floor, x, z }) => roomAt(floor, x, z)?.id.startsWith('tower'))
    const floorsOn = (night: number) => inTower.filter((machine) => isMachineOn(night, machine)).map(({ floor }) => floor)
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(floorsOn)).toEqual([[], [0], [3], [6], [9], [9], [9], [9]])
  })

  it('gives every walkable room at least one reachable cell', () => {
    for (const room of rooms.filter((entry) => entry.kind !== 'stairs' && !isSolid(entry))) {
      const [area] = room.rects
      const target = { floor: room.floor, x: (area.x0 + area.x1) / 2, z: (area.z0 + area.z1) / 2 }
      expect(findPath(start, target, isUndergroundRoom(room) ? { doorPenalty: () => 0 } : {}), room.id).not.toBeNull()
    }
  })

  it('routes around a door that is locked', () => {
    const bridge = doors.find((door) => door.opensNight > 1)!
    expect(findPath(start, NEST, { doorPenalty: (door) => (door === bridge.id ? Infinity : 0) })).toBeNull()
  })

  it('opens the basement on the second night', () => {
    const escape = { floor: -1, x: 109.5, z: -3.5 }
    expect(roomAt(escape.floor, escape.x, escape.z)?.id).toBe('escape')
    expect([1, 2, 5].map((night) => isOpenOn(night, escape))).toEqual([false, true, true])
  })

  it('opens the archive on the third night with a way out at each end', () => {
    const archive = { floor: -1, x: 56, z: 11.4 }
    expect(roomAt(archive.floor, archive.x, archive.z)?.id).toBe('archive')
    expect([1, 2, 3, 5].map((night) => isOpenOn(night, archive))).toEqual([false, false, true, true])
    const exits = doors.filter(({ id, rooms: sides }) => sides.includes('archive') && !descents.includes(id))
    expect(exits).toHaveLength(2)
    for (const { id } of exits) expect(findPath(archive, start, { doorPenalty: (door) => (door === id ? Infinity : 0) })).not.toBeNull()
  })

  it('leaves a way down from the 3rd floor when either staircase is cut off', () => {
    const corridor = { floor: 2, x: 114, z: 16 }
    expect([2, 3].map((night) => isOpenOn(night, corridor))).toEqual([false, true])
    const halls = doors.filter(({ rooms: sides }) => ['stairhall', 'eastStairhall'].some((hall) => sides.includes(hall)))
    expect(halls).toHaveLength(2)
    for (const { id } of halls) expect(findPath(corridor, start, { doorPenalty: (door) => (door === id ? Infinity : 0) })).not.toBeNull()
  })

  it('opens the tower a few floors at a time from the second night', () => {
    const halls = rooms.filter(({ id, floor }) => id.startsWith(`towerHall${floor}`))
    const openFloors = (night: number) => [...new Set(halls.filter(({ floor, rects: [{ x0, z0 }] }) => isOpenOn(night, { floor, x: x0 + 1, z: z0 + 1 })).map(({ floor }) => floor))]
    expect([1, 2, 3, 4, 5].map((night) => openFloors(night).length)).toEqual([0, 4, 4, 7, 10])
  })

  it('keeps the hot tub on the top floor of the tower without blocking a desk', () => {
    expect(roomAt(hotTub.floor, hotTub.x, hotTub.z)?.id).toBe('towerHall9')
    expect(hotTub.collider).toBeTruthy()
    const desks = spots.filter(({ floor, x, z }) => roomAt(floor, x, z)?.id === 'towerHall9')
    expect(desks.length).toBeGreaterThan(3)
    for (const desk of desks) expect(findPath(start, desk)).not.toBeNull()
  })

  it('lets nobody see far across the archive and offers places to hide', () => {
    const world = new World()
    const inside = props.filter(({ room, model }) => room === 'archive' && model === 'stack')
    expect(inside.length).toBeGreaterThan(70)
    expect(world.clear(-1, { x: 46, z: 8.5 }, { x: 60, z: 9.5 }, 1.6)).toBe(false)
    expect(lockers.filter(({ floor, x, z }) => roomAt(floor, x, z)?.id === 'archive').length).toBeGreaterThan(4)
  })

  it('names rooms by position', () => {
    expect(roomAt(START.floor, START.x, START.z)?.id).toBe('entrance')
    expect(roomAt(0, 70, -6)?.id).toBe('simula')
    expect(roomAt(0, -40, 0)).toBeNull()
  })
})

describe('world', () => {
  it('walks up each staircase to the next floor and down again', () => {
    const world = new World()
    for (const stair of stairs.filter(({ isSpiral }) => !isSpiral)) {
      const direction = Math.sign(stair.high - stair.low) * 0.1
      const [dx, dz] = stair.axis === 'x' ? [direction, 0] : [0, direction]
      const steps = Math.ceil((Math.abs(stair.high - stair.low) + 2) / 0.1)
      let body: Body = { floor: stair.floor, ...stairMouth(stair, stair.floor, 1) }
      for (let i = 0; i < steps; i++) body = world.move(body, dx, dz, 0.3)
      expect(body.floor).toBe(stair.floor + 1)
      expect(heightAt(body.floor, body.x, body.z)).toBe((stair.floor + 1) * FLOOR_HEIGHT)
      for (let i = 0; i < steps + 10; i++) body = world.move(body, -dx, -dz, 0.3)
      expect(body.floor).toBe(stair.floor)
      expect(heightAt(body.floor, body.x, body.z)).toBe(stair.floor * FLOOR_HEIGHT)
    }
  })

  it('starts a path on the stairs from the foot or the head of that same staircase', () => {
    for (const stair of stairs.filter(({ isSpiral }) => !isSpiral)) {
      for (const share of [0.1, 0.3, 0.49, 0.51, 0.7, 0.9]) {
        const body = onStair(stair, share)
        const mouth = stairMouth(stair, body.floor)
        const [first] = findPath(body, start, { doorPenalty: () => 0 })!
        expect(first.floor).toBe(body.floor)
        expect(distance(first, mouth)).toBeLessThan(1)
      }
    }
  })

  it('follows the found path round the spiral staircase in both directions', () => {
    const world = new World()
    const stair = stairs.find(({ isSpiral }) => isSpiral)!
    const [below, above] = [stair.floor, stair.floor + 1].map((floor): Body => ({ floor, ...stairMouth(stair, floor, 1) }))
    for (const [from, to] of [[below, above], [above, below]]) {
      let body = from
      let height = heightAt(from.floor, from.x, from.z)
      for (const step of findPath(from, to)!) {
        for (let i = 0; i < 12; i++) {
          const [dx, dz] = [step.x - body.x, step.z - body.z]
          const share = Math.min(1, 0.1 / (Math.hypot(dx, dz) || 1))
          body = world.move(body, dx * share, dz * share, 0.3)
          const next = heightAt(body.floor, body.x, body.z)
          expect(Math.abs(next - height)).toBeLessThan(0.3)
          height = next
        }
      }
      expect(body.floor).toBe(to.floor)
      expect(height).toBe(to.floor * FLOOR_HEIGHT)
    }
  })

  it('stops at closed doors and passes open ones', () => {
    const world = new World()
    const door = doors.find((entry) => entry.alongX && entry.floor === 0)!
    const from = { floor: door.floor, x: door.x, z: door.z + 1.2 }
    expect(world.move(from, 0, -2.4, 0.3).z).toBeGreaterThan(door.z)
    world.doorOpen[door.id] = true
    expect(world.move(from, 0, -2.4, 0.3).z).toBeLessThan(door.z)
  })

  it('blocks sight through walls and closed doors but not through open ones', () => {
    const world = new World()
    const door = doors.find((entry) => entry.alongX && entry.floor === 0 && entry.kind === 'single')!
    const a = { x: door.x, z: door.z + 1 }
    const b = { x: door.x, z: door.z - 1 }
    expect(world.clear(0, a, b, 1.6)).toBe(false)
    world.doorOpen[door.id] = true
    expect(world.clear(0, a, b, 1.6)).toBe(true)
    expect(world.clear(0, { x: a.x + 3, z: a.z }, { x: b.x + 3, z: b.z }, 1.6)).toBe(false)
  })

  it('never lets a body leave the building', () => {
    const world = new World()
    let body: Body = { floor: 0, x: START.x, z: START.z }
    for (let i = 0; i < 4000; i++) {
      const angle = Math.sin(i * 0.013) * 9 + i * 0.002
      body = world.move(body, Math.sin(angle) * 0.25, Math.cos(angle) * 0.25, 0.3)
      if (!roomAt(body.floor, body.x, body.z)) throw new Error(`escaped at ${body.x},${body.z}`)
    }
  })

  it('measures the same distances in small steps as all at once', () => {
    const stepwise = measureDistances(START)
    let steps = 1
    while (!stepwise.settle(500)) steps++
    const places = spots.filter((_, index) => index % 10 === 0)
    expect(steps).toBeGreaterThan(20)
    expect(places.map(stepwise.to)).toEqual(places.map((place) => measureDistances(START).to(place)))
  })

  it('finds a walkable cell near the start', () => {
    expect(nearestCell(START.floor, START.x, START.z)).toBeGreaterThanOrEqual(0)
  })
})

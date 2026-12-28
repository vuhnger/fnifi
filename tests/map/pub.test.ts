import { describe, expect, it } from 'vitest'
import { START, doors, heightAt, roomById, walls } from '../../shared/map/building.ts'
import { lockers, props } from '../../shared/map/furniture/furniture.ts'
import { findPath } from '../../shared/map/nav.ts'
import { STAGE, STAGE_HEIGHT, STEPS_EAST, STEPS_SOUTH, STEP_COUNT, STEP_DEPTH, STEP_RISE, PUB_WINDOW, pubChairs, pubFixtures, pubLockers, pubPosts, pubSpots, pubTables } from '../../shared/map/pub.ts'
import { JUMP_HEIGHT, EYE_CROUCHED, EYE_STANDING, LEDGE, PLAYER_RADIUS, itemSpots } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { mountsIn } from '../../shared/objectives/sites.ts'
import { World } from '../../shared/map/world.ts'
import { Walker } from '../../src/game/player/walker.ts'

const start = { ...START }
const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
const measureDistance = (target: { x: number; z: number }, options?: Parameters<typeof findPath>[2]) => {
  const end = findPath(start, { floor: -1, x: target.x, z: target.z }, options)?.at(-1)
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
      expect(measureDistance(spot), JSON.stringify(spot)).toBeLessThan(1.5)
    }
  })

  it('keeps every hiding place within reach', () => {
    for (const planned of pubLockers) {
      expect(lockers.some((locker) => locker.floor === -1 && near(locker, planned) < 0.01), JSON.stringify(planned)).toBe(true)
      expect(measureDistance(planned), JSON.stringify(planned)).toBeLessThan(1.7)
    }
  })

  it('keeps every door around it open to walk through', () => {
    const around = doors.filter(({ rooms }) => rooms.includes('escape') || rooms.includes('escapeToilets') || rooms.includes('beerStore'))
    expect(around.length).toBeGreaterThanOrEqual(3)
    for (const { x, z, alongX } of around) {
      for (const side of [-0.6, 0.6]) expect(measureDistance(alongX ? { x, z: z + side } : { x: x + side, z }, { doorPenalty: () => 0 }), `${x},${z}`).toBeLessThan(0.5)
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
    expect(measureDistance(middle)).toBeLessThan(0.5)
  })

  it('wraps the sitting steps around the room, higher toward the walls and open to climb', () => {
    const floor = heightAt(-1, 113, -8)
    for (let step = 0; step < STEP_COUNT; step++) {
      const depth = (step + 0.6) * STEP_DEPTH
      for (const seat of [{ x: STEPS_EAST + depth, z: -8 }, { x: 114, z: STEPS_SOUTH + depth }, { x: 106, z: STEPS_SOUTH + depth }]) {
        expect(heightAt(-1, seat.x, seat.z) - floor, JSON.stringify(seat)).toBeCloseTo((step + 1) * STEP_RISE)
        expect(measureDistance(seat), JSON.stringify(seat)).toBeLessThan(0.5)
      }
    }
  })

  it('has one long window above the steps, at the eyes of whoever sits on the top one or stands on the one below', () => {
    const [ribbon, ...others] = walls.filter(({ kind }) => kind === 'ribbon')
    expect(others).toEqual([])
    const z = (ribbon.z1 + ribbon.z2) / 2
    const floor = heightAt(-1, 113, z)
    const top = ribbon.x1 - 0.5
    for (const eye of [heightAt(-1, top, z) + EYE_CROUCHED, heightAt(-1, top - STEP_DEPTH, z) + EYE_STANDING]) {
      expect(eye - floor).toBeGreaterThan(PUB_WINDOW.sill)
      expect(eye - floor).toBeLessThan(PUB_WINDOW.head)
    }
  })

  it('leaves the rooms behind the pub level', () => {
    const floor = heightAt(-1, 110, -8)
    for (const [x, z] of [[111, -1], [117, 1], [113, 0], [116, 4]]) expect(heightAt(-1, x, z), `${x},${z}`).toBe(floor)
  })
})

describe('the sitting steps', () => {
  const world = new World()
  const foot = { floor: -1 as const, x: 113.3, z: STEPS_SOUTH - 0.6 }
  const floor = heightAt(-1, foot.x, foot.z)
  const climbed = ({ x, z }: { x: number; z: number }) => Math.round((heightAt(-1, x, z) - floor) / STEP_RISE)
  const press = (walker: Walker, forward: number, seconds: number, isJumping = false) => {
    let highest = 0
    for (let time = 0; time < seconds; time += 1 / 60) {
      if (isJumping) walker.jump()
      walker.stamina = 1
      walker.step(1 / 60, { forward, strafe: 0, sprint: false, crouch: false }, world)
      highest = Math.max(highest, walker.height)
    }
    return highest
  }

  it('are too tall to walk up but low enough to jump onto', () => {
    expect(STEP_RISE).toBeGreaterThan(LEDGE)
    expect(STEP_RISE).toBeLessThan(JUMP_HEIGHT)
  })

  it('stop whoever walks and carry whoever jumps to the top', () => {
    const walker = new Walker(foot)
    press(walker, 1, 3)
    expect(climbed(walker.body)).toBe(0)
    press(walker, 1, 6, true)
    expect(climbed(walker.body)).toBe(STEP_COUNT)
  })

  it('drop whoever walks off them', () => {
    const walker = new Walker({ ...foot, z: STEPS_SOUTH + STEP_DEPTH / 2 })
    expect(press(walker, -1, 2)).toBeGreaterThan(STEP_RISE * 0.8)
    expect(climbed(walker.body)).toBe(0)
    expect(walker.height).toBe(0)
  })

  it('hold back a player on the server until they jump, and never a monster', () => {
    const sim = new Simulation(1)
    sim.addPlayer('p', 'P')
    sim.startNight(1)
    const player = sim.players.get('p')!
    const edge = { ...foot, z: STEPS_SOUTH - 0.1 }
    const step = { ...edge, z: STEPS_SOUTH + 0.1 }
    const measureArrival = (height: number) => {
      player.body = { ...edge }
      player.height = 0
      sim.update(0.05)
      sim.applyInput('p', { ...step, yaw: 0, pitch: 0, crouched: false, height, light: false })
      return climbed(player.body)
    }
    expect(measureArrival(0)).toBe(0)
    expect(measureArrival(JUMP_HEIGHT)).toBe(1)
    expect(climbed(world.move(edge, 0, 0.2, PLAYER_RADIUS))).toBe(1)
  })
})

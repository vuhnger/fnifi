import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { START } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { wrapAngle } from '../../shared/common/math.ts'
import { EYE_STANDING } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { PlayerView } from '../../shared/game/state.ts'
import { Head, watchedPlayer } from '../../src/game/player/head.ts'
import { Walker } from '../../src/game/player/walker.ts'

function crew() {
  const sim = new Simulation(1)
  sim.addPlayer('a', 'A')
  sim.addPlayer('b', 'B')
  sim.startNight(1)
  return sim.snapshot('a').players
}

function look(change: Partial<PlayerView>, yaw = 0) {
  const [player] = crew()
  const self = { ...player, ...change }
  const walker = new Walker(START)
  walker.yaw = yaw
  const camera = new THREE.PerspectiveCamera()
  new Head().follow(1 / 60, camera, walker, self, self, true)
  return { camera, walker }
}

describe('the view', () => {
  it('stays with the player until they are dead, then follows a teammate', () => {
    const [self, mate] = crew()
    expect(watchedPlayer({ players: [self, mate] }, self)).toBe(self)
    const dead = { ...self, status: 'dead' as const }
    expect(watchedPlayer({ players: [dead, mate] }, dead)).toBe(mate)
    expect(watchedPlayer({ players: [dead] }, dead)).toBe(dead)
  })

  it('stands at eye height and falls to the floor when the player is down', () => {
    const standing = look({}).camera.position.y
    expect(standing).toBeCloseTo(EYE_STANDING)
    expect(look({ status: 'downed' }).camera.position.y).toBeLessThan(standing / 2)
  })

  it.each([
    ['near', 1, false, 0.05, 1],
    ['far away', 60, false, 0, 0.001],
    ['near in calm mode', 1, true, 0, 0.001],
  ])('is rocked by a blast %s', (_, distance, isCalm, least, most) => {
    const [self] = crew()
    const camera = new THREE.PerspectiveCamera()
    const head = new Head()
    const walker = new Walker(START)
    head.feelBlast(distance)
    const swings = Array.from({ length: 300 }, () => {
      head.follow(1 / 60, camera, walker, self, self, isCalm)
      return Math.abs(camera.rotation.x)
    })
    expect(Math.max(...swings)).toBeGreaterThanOrEqual(least)
    expect(Math.max(...swings)).toBeLessThan(most)
    expect(swings.at(-1)).toBeCloseTo(0)
  })

  it('stays upright for the last one out of the building', () => {
    const { position, rotation } = look({ status: 'left' }).camera
    expect(position.y).toBeCloseTo(EYE_STANDING)
    expect(rotation.z).toBeCloseTo(0)
  })

  it('peeks out through the slits of a locker', () => {
    const [locker] = lockers
    const { camera, walker } = look({ status: 'hidden', locker: 0 }, locker.yaw + Math.PI)
    expect(Math.hypot(camera.position.x - locker.x, camera.position.z - locker.z)).toBeCloseTo(0.3)
    expect(Math.abs(wrapAngle(walker.yaw - locker.yaw))).toBeCloseTo(0.7)
  })

  it('jumps to a distant teammate and glides after a near one', () => {
    const [self, mate] = crew()
    const head = new Head()
    const camera = new THREE.PerspectiveCamera()
    const far = { ...mate, ...START, x: START.x + 20 }
    const follow = (watched: PlayerView) => head.follow(1 / 60, camera, new Walker(START), { ...self, status: 'dead' }, watched, true)
    follow(far)
    expect(camera.position.x).toBeCloseTo(far.x)
    follow({ ...far, x: far.x + 1 })
    expect(camera.position.x).toBeGreaterThan(far.x)
    expect(camera.position.x).toBeLessThan(far.x + 0.5)
  })

  it('lies by the floor and looks up at the one who hauls, following the server without a jump', () => {
    const { camera, walker } = look({ taken: 'dragged' })
    expect(camera.position.y).toBeLessThan(EYE_STANDING / 2)
    const hauler = { ...walker.body, z: walker.body.z - 2 }
    const goal = { ...walker.body, z: walker.body.z - 0.3 }
    const from = walker.body.z
    walker.beHauled(1 / 60, goal, hauler)
    expect(from - walker.body.z).toBeGreaterThan(0)
    expect(from - walker.body.z).toBeLessThan(0.1)
    for (let frame = 0; frame < 120; frame++) walker.beHauled(1 / 60, goal, hauler)
    expect(walker.body.z).toBeCloseTo(goal.z)
    expect(Math.abs(wrapAngle(walker.yaw - Math.PI))).toBeLessThan(0.05)
    expect(walker.pitch).toBeGreaterThan(0.4)
  })

  it('reels when something screams in their face, unless effects are calm', () => {
    const widest = (isCalm: boolean) => {
      const [self] = crew()
      const head = new Head()
      const camera = new THREE.PerspectiveCamera()
      head.vertigo = 1
      return Math.max(...Array.from({ length: 90 }, () => {
        head.follow(1 / 60, camera, new Walker(START), self, self, isCalm)
        return Math.abs(camera.rotation.z)
      }))
    }
    expect(widest(false)).toBeGreaterThan(0.25)
    expect(widest(true)).toBeCloseTo(0)
  })
})

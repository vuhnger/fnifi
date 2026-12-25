import * as THREE from 'three'
import { expect, it } from 'vitest'
import { doors, roomAt, walls } from '../../shared/map/building.ts'
import { distance } from '../../shared/common/math.ts'
import { type MishapEvent, mishapPlans } from '../../shared/oddities/mishaps.ts'
import { MISHAPS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { clingable } from '../../shared/monster/climbing.ts'
import { CeilingArm } from '../../src/render/oddities/mishaps/ceilingArm.ts'
import { RisingBlood, Roaches } from '../../src/render/oddities/mishaps/swarms.ts'
import { tick } from '../support/bot.ts'

const SPOTS = [[0, 40, 15.5], [0, 90, 16], [1, 24, 16], [1, 0, 8], [2, 100, 15], [1, 66, 5]] as const
const TURNS = 8

function watch(night: number, seed: number) {
  const sim = new Simulation(seed)
  sim.addPlayer('ada', 'Ada')
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  sim.monster.state = 'absent'
  const ada = sim.players.get('ada')!
  const seen: { event: MishapEvent; from: { floor: number; x: number; z: number } }[] = []
  for (const [floor, x, z] of SPOTS) for (let turn = 0; turn < TURNS; turn++) {
    ada.body = { floor, x, z }
    ada.yaw = (turn / TURNS) * Math.PI * 2
    sim.drain()
    tick(sim, 20)
    for (const event of sim.drain()) if (event.type === 'mishap') seen.push({ event, from: { ...ada.body } })
  }
  return seen
}

const mild = watch(1, 3)
const wild = [...watch(5, 3), ...watch(5, 4)]

it('lets something go wrong now and then, more often on later nights', () => {
  expect(mild.length).toBeGreaterThan(2)
  expect(wild.length / 2).toBeGreaterThan(mild.length)
  expect(new Set(wild.map(({ event }) => event.kind)).size).toBeGreaterThanOrEqual(5)
})

it('keeps the invisible visitor away on the first night', () => {
  for (const { event } of mild) expect(mishapPlans[event.kind].fromNight).toBe(1)
})

it('happens where the player can see it and where it belongs', () => {
  for (const { event, from } of [...mild, ...wild]) {
    expect(event.floor).toBe(from.floor)
    expect(distance(event, from)).toBeLessThan(MISHAPS.wallReach[1] + 0.5)
    const { finds } = mishapPlans[event.kind]
    if (finds === 'ceiling' || finds === 'floor') expect(clingable(event)).toBe(true)
    else {
      expect(doors.some((door) => door.floor === event.floor && distance(door, event) < door.width / 2)).toBe(false)
      expect(roomAt(event.floor, event.x + Math.sin(event.yaw) * 0.3, event.z + Math.cos(event.yaw) * 0.3)).not.toBeNull()
      expect(walls.some(({ floor, x1, z1, x2, z2 }) => floor === event.floor && Math.abs((event.x - x1) * (z2 - z1) - (event.z - z1) * (x2 - x1)) < 0.01)).toBe(true)
    }
  }
})

it('moves the new ones without leaving the room between the floor and the ceiling', () => {
  for (const [effect, seconds] of [[new Roaches(1), 9], [new RisingBlood(1), 14], [new CeilingArm(), 9]] as const) {
    effect.start(new THREE.Matrix4(), Infinity)
    for (let age = 0; age < seconds; age += 0.25) {
      effect.update(0.25)
      effect.root.updateMatrixWorld(true)
      const { min } = new THREE.Box3().setFromObject(effect.root, true)
      expect(min.y).toBeGreaterThan(-0.02)
      expect(Math.max(-min.x, -min.z)).toBeLessThan(3.2)
    }
  }
})

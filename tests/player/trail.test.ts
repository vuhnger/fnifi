import { beforeEach, describe, expect, it } from 'vitest'
import { UV_LAMP } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { ShineEvent } from '../../shared/player/trail.ts'
import { tick } from '../support/bot.ts'

const SOUTH = 0
const HALL = { floor: 0, x: 40, z: 15.5 } as const
let sim: Simulation
let ada: Simulation['players'] extends Map<string, infer Player> ? Player : never

function shine() {
  sim.drain()
  sim.act('ada', { type: 'shine', yaw: SOUTH })
  return sim.drain().find((event): event is ShineEvent => event.type === 'shine')
}

function walkHim(from: number, to: number, floor: 0 | 1 = 0) {
  sim.monster.state = 'patrol'
  for (let x = from; x <= to; x += 0.2) {
    sim.monster.body = { ...HALL, floor, x }
    sim.update(0.05)
  }
  sim.monster.state = 'absent'
}

function begin(night: number, seed = 5) {
  sim = new Simulation(seed)
  sim.addPlayer('ada', 'Ada')
  sim.startNight(night)
  ada = sim.players.get('ada')!
  ada.body = { ...HALL }
  ada.bag = ['uvLamp']
  sim.mercy = true
  sim.monster.arrive = () => undefined
  sim.monster.update = () => undefined
  sim.monster.state = 'absent'
}

beforeEach(() => begin(1))

describe('the UV lamp', () => {
  it('shows the way he went, with the toes forward', () => {
    walkHim(44, 52)
    const { marks } = shine()!
    expect(marks.length).toBeGreaterThan(7)
    expect(marks.every(({ floor, isBare }) => floor === 0 && !isBare)).toBe(true)
    for (const { yaw } of marks.slice(1)) expect(yaw).toBeCloseTo(Math.PI / 2, 1)
  })

  it('shows nothing from another floor, from far away or from long ago', () => {
    walkHim(44, 52, 1)
    walkHim(HALL.x + UV_LAMP.range + 2, HALL.x + UV_LAMP.range + 8)
    expect(shine()!.marks).toEqual([])
    begin(1)
    walkHim(44, 52)
    tick(sim, UV_LAMP.memorySeconds + 1)
    walkHim(90, 91)
    expect(shine()!.marks).toEqual([])
  })

  it('works as many times as it has flashes, one at a time', () => {
    for (let left = UV_LAMP.uses - 1; left >= 0; left--) {
      expect(shine()?.left).toBe(left)
      expect(shine()).toBeUndefined()
      tick(sim, UV_LAMP.seconds + 0.1)
    }
    expect(ada.bag).toEqual([])
  })

  it('sometimes finds bare feet right behind you, never on the first night', () => {
    const isFollowed = (night: number, seed: number) => {
      begin(night, seed)
      return shine()!.marks.some(({ isBare }) => isBare)
    }
    const seeds = Array.from({ length: 12 }, (_, seed) => seed)
    expect(seeds.some((seed) => isFollowed(1, seed))).toBe(false)
    const followed = seeds.filter((seed) => isFollowed(3, seed)).length
    expect(followed).toBeGreaterThan(0)
    expect(followed).toBeLessThan(seeds.length)
  })
})

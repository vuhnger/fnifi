import { beforeEach, describe, expect, it } from 'vitest'
import { type SnapEvent, trickNames } from '../../shared/player/camera.ts'
import { CAMERA } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { strings } from '../../src/locales/strings.ts'
import { describeSnapshot } from '../../src/ui/hud/print.ts'
import { tick } from '../support/bot.ts'

const SOUTH = 0
let sim: Simulation
let ada: Simulation['players'] extends Map<string, infer Player> ? Player : never

function snap(yaw = SOUTH) {
  sim.drain()
  sim.act('ada', { type: 'snap', yaw })
  return sim.drain().find((event): event is SnapEvent => event.type === 'snap')
}

function reload() {
  tick(sim, CAMERA.seconds + 0.1)
  sim.monster.state = 'absent'
  ada.bag = ['camera']
}

function placeHim(x: number, z: number, floor = ada.body.floor) {
  sim.monster.state = 'patrol'
  sim.monster.body = { floor, x: ada.body.x + x, z: ada.body.z + z }
}

beforeEach(() => {
  sim = new Simulation(5)
  sim.addPlayer('ada', 'Ada')
  sim.startNight(2)
  ada = sim.players.get('ada')!
  sim.monster.arrive = () => undefined
  sim.monster.state = 'absent'
  ada.bag = ['camera']
})

describe('the instant camera', () => {
  it('takes as many pictures as there is film, one at a time', () => {
    for (let left = CAMERA.uses - 1; left >= 0; left--) {
      expect(snap()?.left).toBe(left)
      expect(snap()).toBeUndefined()
      tick(sim, CAMERA.seconds + 0.1)
    }
    expect(ada.bag).toEqual([])
    expect(snap()).toBeUndefined()
  })

  it('finds him through the walls where it points, and nowhere else', () => {
    placeHim(3, 20)
    expect(snap()?.him?.distance).toBeCloseTo(Math.hypot(3, 20))
    reload()
    expect(snap(Math.PI)?.him).toBeNull()
    reload()
    placeHim(0, CAMERA.range + 1)
    expect(snap()?.him).toBeNull()
    reload()
    placeHim(0, 5, 2)
    expect(snap()?.him).toBeNull()
  })

  it('shows the victim who follows', () => {
    const { floor, x, z } = ada.body
    Object.assign(sim.follower, { state: 'follow', victim: ada, body: { floor, x, z: z + 6 } })
    expect(snap()?.him).toEqual({ yaw: SOUTH, distance: 6, foe: 'follower' })
  })

  it('is heard by him', () => {
    placeHim(0, -CAMERA.noise / 2)
    const heard: number[] = []
    sim.monster.hear = (_, radius) => void heard.push(radius)
    snap()
    expect(heard).toEqual([CAMERA.noise])
  })

  it('shows every trick before it repeats one', () => {
    const tricks = trickNames.map(() => {
      reload()
      return snap()!.trick
    })
    expect(new Set(tricks).size).toBe(trickNames.length)
  })

  it('writes a distance only when he is there', () => {
    expect(describeSnapshot({ him: { yaw: 0, distance: 33.6, foe: 'monster' }, trick: 'near', line: 0 })).toBe('34 m')
    for (const trick of trickNames) for (const line of strings.snapshots[trick].keys()) expect(describeSnapshot({ him: null, trick, line })).not.toMatch(/\d m\b/)
  })
})

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LAST_STEP, arrangementKinds, planArrangements, rearrange } from '../../../shared/map/furniture/arrangements.ts'
import { spots } from '../../../shared/map/furniture/furniture.ts'
import { distance } from '../../../shared/common/math.ts'
import { createRng } from '../../../shared/common/rng.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { scenes } from '../../../src/render/map/areas/arrangements.ts'
import { merged } from '../../../src/render/oddities/pieces/shapes.ts'

const MOST_TRIANGLES = 6000

describe('things left on tables', () => {
  it('differ from game to game, are the same for everyone in one game and grow in number', () => {
    expect(planArrangements(7, 2)).toEqual(planArrangements(7, 2))
    expect(planArrangements(8, 2)).not.toEqual(planArrangements(7, 2))
    expect(planArrangements(7, 5).length).toBeGreaterThan(planArrangements(7, 1).length)
    const variantOf = (night: number) => {
      const sim = new Simulation(3)
      sim.addPlayer('ada', 'Ada')
      sim.startNight(night)
      return sim.snapshot('ada').variant
    }
    expect(variantOf(2)).toBe(variantOf(2))
    expect(variantOf(3)).not.toBe(variantOf(2))
  })

  it('never cover a place where a bottle can stand', () => {
    for (let variant = 0; variant < 20; variant++) {
      for (const place of planArrangements(variant, 6)) expect(spots.filter((spot) => spot.floor === place.floor && distance(spot, place) < 0.5)).toEqual([])
    }
  })

  it('go one step further each time nobody looks, and stop earlier on the first night', () => {
    const [place] = planArrangements(1, 1)
    const beside = { floor: place!.floor, x: place!.x, z: place!.z - 2, yaw: 0 }
    const stepsAfter = (night: number, looks: number) => {
      const state = rearrange(place!, night)
      for (let look = 0; look < looks; look++) for (const [yaw, seconds] of [[0, 2], [Math.PI, 4]] as const) for (let time = 0; time < seconds; time += 0.1) state.update(0.1, [{ ...beside, yaw }])
      return state.turned
    }
    expect(stepsAfter(1, 1)).toBe(1)
    expect(stepsAfter(1, 9)).toBe(2)
    expect(stepsAfter(5, 9)).toBe(LAST_STEP)
  })

  it.each(arrangementKinds)('%s stands on the table at every step without costing much', (kind) => {
    const draw = scenes[kind](createRng(4), MAX_PLAYERS)
    for (let step = 0; step <= LAST_STEP; step++) {
      const geometry = merged(draw(step))
      const { min, max } = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute)
      expect(min.y).toBeGreaterThan(-0.02)
      expect(Math.max(-min.x, max.x)).toBeLessThan(0.48)
      expect(Math.max(-min.z, max.z)).toBeLessThan(0.48)
      expect(geometry.attributes.position!.count / 3).toBeLessThan(MOST_TRIANGLES)
    }
  })
})

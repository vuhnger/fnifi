import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CEILING_HEIGHT, doors } from '../../../shared/map/building.ts'
import { type FloorKind, floorKinds, lastStepOf, planFloorArrangements, startle } from '../../../shared/map/furniture/floorArrangements.ts'
import { spots } from '../../../shared/map/furniture/furniture.ts'
import { distance } from '../../../shared/common/math.ts'
import { isWalkable } from '../../../shared/map/nav.ts'
import { createRng } from '../../../shared/common/rng.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import { floorScenes, lights } from '../../../src/render/map/areas/arrangements/floor.ts'
import { merged } from '../../../src/render/oddities/pieces/shapes.ts'

const MOST_TRIANGLES = 9000
const place = (kind: FloorKind) => ({ kind, floor: 1, x: 10, z: 10 })

describe('things laid out on the floor', () => {
  it('differ from game to game, are the same for everyone in one game and grow in number', () => {
    expect(planFloorArrangements(7, 2)).toEqual(planFloorArrangements(7, 2))
    expect(planFloorArrangements(8, 2)).not.toEqual(planFloorArrangements(7, 2))
    expect(planFloorArrangements(7, 5).length).toBeGreaterThan(planFloorArrangements(7, 1).length)
  })

  it('lie where one can walk, away from doors and bottles', () => {
    for (let variant = 0; variant < 20; variant++) {
      for (const found of planFloorArrangements(variant, 6)) {
        expect(isWalkable(found)).toBe(true)
        expect([...doors, ...spots].filter((other) => other.floor === found.floor && distance(other, found) < 0.9)).toEqual([])
      }
    }
  })

  it('start by themselves when somebody comes near and run to their end', () => {
    const state = startle(place('books'))
    state.update(1, [{ floor: 1, x: 10, z: 16, yaw: 0 }, { floor: 0, x: 10, z: 10, yaw: 0 }])
    expect(state.turned).toBe(0)
    state.update(0.1, [{ floor: 1, x: 10, z: 12, yaw: 0 }])
    expect(state.turned).toBeGreaterThan(0)
    for (let i = 0; i < 40; i++) state.update(0.1, [])
    expect(state.turned).toBe(lastStepOf('books'))
  })

  it('change behind your back when nobody looks', () => {
    const state = startle(place('shoes'))
    for (const yaw of [0, Math.PI]) for (let i = 0; i < 40; i++) state.update(0.1, [{ floor: 1, x: 10, z: 8, yaw }])
    expect(state.turned).toBe(1)
  })

  it.each(floorKinds)('%s fits between the floor and the ceiling at every step without costing much', (kind) => {
    const draw = floorScenes[kind](createRng(4), MAX_PLAYERS)
    const light = lights[kind]?.(createRng(4))
    for (let step = 0; step <= lastStepOf(kind); step++) {
      const geometry = merged([...draw(step), ...(light?.(step).shapes ?? [])])
      const { min, max } = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute)
      expect(min.y).toBeGreaterThan(-0.05)
      expect(max.y).toBeLessThan(CEILING_HEIGHT)
      expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(1)
      expect(geometry.attributes.position!.count / 3).toBeLessThan(MOST_TRIANGLES)
    }
  })
})

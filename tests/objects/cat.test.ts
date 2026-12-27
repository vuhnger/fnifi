import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Simulation } from '../../shared/game/simulation.ts'
import { roomAt } from '../../shared/map/building.ts'
import { catCalls, outcomes, touchables } from '../../shared/objects/touch.ts'
import { touchCues } from '../../src/game/cues/touchCues.ts'
import { ball, createSurface } from '../../src/render/objects/cat/field.ts'

const cats = touchables.filter(({ kind }) => kind === 'cat')

describe('the cat in the kitchen', () => {
  it('sits in one sink, in the kitchen', () => {
    expect(cats).toHaveLength(1)
    const [{ floor, x, z }] = cats
    expect(roomAt(floor, x, z)?.id).toBe('kitchen')
  })

  it('meows and is heard every time someone washes it', () => {
    const [cat] = cats
    const sim = new Simulation(7)
    const player = sim.addPlayer('a', 'Ada')!
    sim.startNight(1)
    sim.mercy = true
    const heard = vi.spyOn(sim, 'noise')
    for (let turn = 0; turn < 8; turn++) {
      sim.time += 60
      player.body = { floor: cat.floor, x: cat.x, z: cat.z + 0.8 }
      sim.drain()
      heard.mockClear()
      sim.act('a', { type: 'touch', id: cat.id })
      const [event] = sim.drain().filter((event) => event.type === 'touch')
      expect(['washedCat', 'howlingCat']).toContain(event.outcome)
      expect(touchCues[event.outcome].map(([name]) => name)).toEqual(expect.arrayContaining(['tapRun', 'meow']))
      expect(heard).toHaveBeenCalledWith(player.body, outcomes[event.outcome].noise)
    }
  })

  it('finishes every meow before it can be washed again', () => {
    for (const [call, starts] of Object.entries(catCalls)) expect(Math.max(...starts)).toBeLessThan(outcomes[call as keyof typeof catCalls].seconds - 1)
  })
})

describe('a surface around a field', () => {
  it('lies on the shape and faces outwards', () => {
    const { attributes: { position }, index } = createSurface(ball([0, 0, 0], [0.1, 0.1, 0.1]), [-0.15, -0.15, -0.15], [0.15, 0.15, 0.15], 0.02)
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(position, index!.getX(i))
    for (let i = 0; i < index!.count; i += 3) {
      const triangle = new THREE.Triangle(corner(i), corner(i + 1), corner(i + 2))
      expect(triangle.a.length()).toBeCloseTo(0.1, 3)
      expect(triangle.getNormal(new THREE.Vector3()).dot(triangle.a)).toBeGreaterThan(0)
    }
    expect(index!.count).toBeGreaterThan(600)
  })
})

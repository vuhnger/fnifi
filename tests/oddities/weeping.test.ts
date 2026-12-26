import { describe, expect, it, vi } from 'vitest'
import { spiralPoint, stairs } from '../../shared/map/building.ts'
import { WEEPING_SPOT } from '../../shared/oddities/mourners.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import type { MonsterView } from '../../shared/game/state.ts'
import type { Listener } from '../../src/audio/engine/places.ts'
import { Weeping } from '../../src/audio/oddities/weeping.ts'

const spiral = stairs.find(({ id }) => id === 'spiral')!
const absent: MonsterView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 0, state: 'absent', riding: false, target: null, cling: -1, berserk: false, form: 'man' }
const beside: Listener = { ...WEEPING_SPOT, x: WEEPING_SPOT.x + 2 }

function listen(seconds: number, listener: Listener, monster = absent) {
  const loop = { move: vi.fn(), gain: vi.fn<(value: number, seconds?: number) => void>(), rate: vi.fn(), occlude: vi.fn<(amount: number) => void>(), stop: vi.fn() }
  const engine = { loop: vi.fn(() => loop) }
  const weeping = new Weeping(engine, 3)
  for (let time = 0; time < seconds; time += 0.1) weeping.update(0.1, listener, monster)
  const gains = loop.gain.mock.calls.map(([value]) => value)
  return { engine, loop, weeping, gains, loudest: Math.max(...gains) }
}

const onStairs = (progress: number): Listener => ({ floor: progress > 0.5 ? 0 : -1, ...spiralPoint(spiral, progress, 1.1) })

describe('the weeping in the archive', () => {
  it('comes from a place a player can reach', () => {
    expect(isWalkable(WEEPING_SPOT)).toBe(true)
  })

  it('grows louder and clearer on the way down the spiral staircase', () => {
    const steps = [0.95, 0.7, 0.45, 0.2].map((progress) => listen(1, onStairs(progress)))
    const loudness = steps.map(({ loudest }) => loudest)
    const occlusion = steps.map(({ loop }) => loop.occlude.mock.calls[0][0])
    expect(loudness).toEqual(loudness.toSorted((a, b) => a - b))
    expect(occlusion).toEqual(occlusion.toSorted((a, b) => b - a))
    expect(listen(1, beside).loudest).toBeGreaterThan(loudness[3])
  })

  it('is heard at the foot of the library stairs and nowhere else upstairs', () => {
    expect(listen(1, { floor: 0, x: 46, z: 4 }).engine.loop).toHaveBeenCalledOnce()
    expect(listen(1, { floor: 0, x: 98, z: 8 }).engine.loop).not.toHaveBeenCalled()
    expect(listen(1, { floor: 1, x: 46, z: 4 }).engine.loop).not.toHaveBeenCalled()
  })

  it('stops dead now and then when somebody is close, and starts again', () => {
    const { gains } = listen(90, beside)
    const silent = gains.filter((gain) => gain === 0).length / gains.length
    expect(silent).toBeGreaterThan(0.1)
    expect(silent).toBeLessThan(0.6)
    expect(listen(90, onStairs(0.95)).gains).not.toContain(0)
  })

  it('gives way to a monster that is near', () => {
    const near: MonsterView = { ...absent, ...beside, state: 'patrol' }
    expect(listen(1, beside, near).loudest).toBeLessThan(listen(1, beside).loudest * 0.6)
  })

  it('stops with the night', () => {
    const { weeping, loop } = listen(1, beside)
    weeping.end()
    expect(loop.stop).toHaveBeenCalledOnce()
  })
})

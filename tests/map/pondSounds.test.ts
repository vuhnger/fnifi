import { describe, expect, it, vi } from 'vitest'
import { LAIR, POND_FLOOR, valveSpots } from '../../shared/map/pond.ts'
import { DepthSounds, exhale, plunge } from '../../src/audio/map/depths.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { uneaseInWater } from '../../src/game/fear/threat.ts'
import { createCrew, put, skipStages } from '../support/divers.ts'

const FRAME = 0.1
const deep = { floor: POND_FLOOR, x: 230, y: 212, z: 230 } as const
const ears = { self: 'p0', monster: { x: 0, y: 0, z: 0, occluded: 0 } }
const listCueNames = (...args: Parameters<typeof listCues>) => listCues(...args).map(([name]) => name)

function listen(seconds: number, state: Partial<Parameters<DepthSounds['update']>[1]>) {
  const loop = { gain: vi.fn(), rate: vi.fn(), stop: vi.fn() }
  const engine = { play: vi.fn(), submerge: vi.fn(), loop: vi.fn(() => loop) }
  const sounds = new DepthSounds(engine as unknown as ConstructorParameters<typeof DepthSounds>[0], 1)
  const update = (change: typeof state) => sounds.update(FRAME, { ...deep, isDry: false, lungs: 1, dive: null, ...change } as Parameters<DepthSounds['update']>[1])
  for (let time = 0; time < seconds; time += FRAME) update(state)
  return { engine, loop, update, breaths: engine.play.mock.calls.filter(([name]) => (name as string) === 'exhale').length }
}

describe('the sound of the pond', () => {
  it('goes dull under water and clears in the air of a pocket', () => {
    const { engine, update } = listen(1, {})
    expect(engine.submerge).toHaveBeenLastCalledWith(true)
    update({ isDry: true })
    expect(engine.submerge).toHaveBeenLastCalledWith(false)
  })

  it('ends on land', () => {
    const { engine, loop, update } = listen(1, {})
    update({ floor: 0 })
    expect(engine.submerge).toHaveBeenLastCalledWith(false)
    expect(loop.stop).toHaveBeenCalledOnce()
  })

  it('breathes faster when the lungs are empty, and not at all in a pocket', () => {
    const [calm, choking, dry] = [{}, { lungs: 0 }, { isDry: true }].map((state) => listen(30, state).breaths)
    expect(calm).toBeGreaterThan(4)
    expect(choking).toBeGreaterThan(calm * 2)
    expect(dry).toBe(0)
  })

  it.each([exhale, plunge])('is made without clipping: %o', (recipe) => {
    const samples = recipe(16000, 1)
    const peak = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
    expect(peak).toBeGreaterThan(0.3)
    expect(peak).toBeLessThanOrEqual(1)
  })
})

describe('the cues of the pond', () => {
  it.each(['in', 'out', 'breath', 'gasp'] as const)('are heard only by the one who does it: %s', (act) => {
    expect(listCueNames({ type: 'dive', act, player: 'p0' }, ears)).not.toEqual([])
    expect(listCueNames({ type: 'dive', act, player: 'p1' }, ears)).toEqual([])
  })

  it('reach both who share air and nobody else', () => {
    const names = ['p0', 'p1', 'p2'].map((self) => listCueNames({ type: 'air', player: 'p0', to: 'p1' }, { ...ears, self }).length)
    expect(names[0]).toBeGreaterThan(0)
    expect(names).toEqual([names[0], names[0], 0])
  })

  it('come from where a valve is', () => {
    for (const [, { x, z }] of listCues({ type: 'valve', id: 2 }, ears)) expect({ x, z }).toEqual({ x: valveSpots[2].x, z: valveSpots[2].z })
  })
})

describe('unease in the pond', () => {
  function feel(change: Partial<{ state: string; maw: number; away: number }>) {
    const { sim, player } = createCrew(1)
    skipStages(sim, 'valves')
    put(sim, player, { x: LAIR.x, y: 12, z: LAIR.z })
    const { dive, players } = sim.snapshot('p0')
    Object.assign(dive!.lurker, { x: LAIR.x, y: 12 - (change.away ?? 9), z: LAIR.z, state: change.state ?? 'lurk' })
    dive!.maw = change.maw ?? null
    return uneaseInWater(dive, players[0])
  }

  it('grows as something comes closer', () => {
    const levels = [{}, { state: 'stalk', away: 9 }, { state: 'stalk', away: 3 }, { state: 'hold', away: 1 }].map(feel)
    expect(levels[0]).toBeGreaterThan(0)
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
    expect(new Set(levels).size).toBe(levels.length)
    expect(levels.at(-1)).toBe(1)
  })

  it('is high when the bottom rises', () => expect(feel({ maw: 2 })).toBeGreaterThan(0.8))

  it('is gone on land', () => {
    const { sim, player } = createCrew(1)
    player.body = { floor: 0, x: 40, z: 15 }
    const { dive, players } = sim.snapshot('p0')
    expect(uneaseInWater(dive, players[0])).toBe(0)
  })
})

import { describe, expect, it, vi } from 'vitest'
import { roomAt } from '../../shared/map/building.ts'
import type { MonsterView } from '../../shared/game/state.ts'
import { Crying, type Hearer } from '../../src/audio/oddities/crying.ts'
import type { LoopHandle } from '../../src/audio/engine/engine.ts'

type Spot = { x: number; y: number; z: number }

const absent: MonsterView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 0, state: 'absent', riding: false, target: null, cling: -1, berserk: false, form: 'man' }
const inCorridor: Hearer = { floor: 0, x: 45, z: 17, night: 1, chased: false }

function listen(seed = 3) {
  const cries: { name: string; spot: Spot; handle: LoopHandle }[] = []
  const loop = vi.fn((name: string, { x, y, z }: Spot) => {
    const handle = { move: vi.fn(), gain: vi.fn(), rate: vi.fn(), occlude: vi.fn(), stop: vi.fn() }
    cries.push({ name, spot: { x, y, z }, handle })
    return handle
  })
  const crying = new Crying({ loop } as unknown as ConstructorParameters<typeof Crying>[0], seed)
  const wait = (seconds: number, hearer = inCorridor, monster = absent) => {
    for (let time = 0; time < seconds; time += 0.1) crying.update(0.1, hearer, monster)
  }
  return { crying, cries, wait }
}

const untilCrying = (seed?: number) => {
  const night = listen(seed)
  while (night.cries.length === 0) night.wait(0.1)
  return night
}

describe('the crying in the rooms', () => {
  it('comes from different rooms at a distance, as a child and as a doll', () => {
    const { cries, wait } = listen()
    wait(3000)
    const rooms = new Set(cries.map(({ spot }) => roomAt(0, spot.x, spot.z)?.id))
    expect(rooms.size).toBeGreaterThan(3)
    expect(rooms).not.toContain(roomAt(0, inCorridor.x, inCorridor.z)?.id)
    expect(new Set(cries.map(({ name }) => name))).toEqual(new Set(['childCrying', 'dollCrying']))
    for (const { spot } of cries) expect(Math.hypot(spot.x - inCorridor.x, spot.z - inCorridor.z)).toBeGreaterThan(8)
  })

  it('stops the moment someone steps into the room', () => {
    const { cries: [{ spot, handle }], wait } = untilCrying()
    wait(1)
    expect(handle.stop).not.toHaveBeenCalled()
    wait(0.1, { ...inCorridor, x: spot.x, z: spot.z })
    expect(handle.stop).toHaveBeenCalledWith(0.03)
  })

  it('dies away by itself', () => {
    const { cries: [{ handle }], wait } = untilCrying()
    wait(31)
    expect(handle.stop).toHaveBeenCalledOnce()
  })

  it('comes more often on later nights and never starts during a chase', () => {
    const heardOn = (hearer: Hearer) => {
      const { cries, wait } = listen()
      wait(3000, hearer)
      return cries.length
    }
    expect(heardOn({ ...inCorridor, night: 5 })).toBeGreaterThan(heardOn(inCorridor) * 1.4)
    expect(heardOn({ ...inCorridor, chased: true })).toBe(0)
  })

  it('stops with the night', () => {
    const { crying, cries: [{ handle }] } = untilCrying()
    crying.end()
    expect(handle.stop).toHaveBeenCalledOnce()
  })
})

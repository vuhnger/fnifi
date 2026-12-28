import { describe, expect, it, vi } from 'vitest'
import { areaAt, findArea } from '../../shared/map/areas.ts'
import { rooms } from '../../shared/map/building.ts'
import { Glimpse, isLookingAt } from '../../shared/oddities/glimpse.ts'
import { AreaSounds } from '../../src/audio/map/areas.ts'
import type { LoopName } from '../../src/audio/engine/synth.ts'
import { getSway, createTone } from '../../src/render/map/light/tones.ts'
import { placeLamps } from '../../src/render/map/light/lampLayout.ts'

const DT = 0.1

function recordLoops() {
  const running: LoopName[] = []
  const gain = vi.fn()
  const engine = {
    loop: vi.fn((name: LoopName) => {
      running.push(name)
      return { gain, rate: vi.fn(), move: vi.fn(), stop: () => void running.splice(running.indexOf(name), 1) }
    }),
  }
  return { running, gain, sounds: new AreaSounds(engine as never) }
}

describe('areas', () => {
  it('finds the area someone stands in', () => {
    expect(areaAt(0, 130, 10)).toBe('canteen')
    expect(areaAt(0, 113, 5)).toBe('kitchen')
    expect(areaAt(0, 60, 17)).toBe('seminars')
    expect(areaAt(1, 60, 17)).toBe('bridge')
    expect(areaAt(2, 110, 16)).toBe('thirdFloor')
    expect(areaAt(-1, 100, 3)).toBe('basement')
    expect(areaAt(0, -500, 0)).toBeNull()
  })

  it('has a room in the building for every area', () => {
    const found = new Set(rooms.map(findArea))
    for (const area of ['canteen', 'kitchen', 'computers', 'seminars', 'bridge', 'library', 'thirdFloor', 'basement'] as const) expect(found).toContain(area)
  })

  it('gives every area a light of its own', () => {
    const lit = [...new Set(placeLamps().map(({ area }) => area))]
    expect(lit).toHaveLength(11)
    expect(new Set(lit.map((area) => createTone(area).color)).size).toBe(11)
  })

  it('never sways a lamp above its full strength or below darkness', () => {
    for (const spot of placeLamps()) {
      for (let time = 0; time < 40; time += 0.37) {
        expect(getSway(spot, time)).toBeGreaterThanOrEqual(0)
        expect(getSway(spot, time)).toBeLessThanOrEqual(1.0001)
      }
    }
  })

  it('plays one bed at a time and stops the electric ones without power', () => {
    const { running, sounds } = recordLoops()
    sounds.update({ floor: 0, x: 130, z: 10, powered: true }, false)
    sounds.update({ floor: 0, x: 131, z: 10, powered: true }, false)
    expect(running).toEqual(['fridges'])
    sounds.update({ floor: 0, x: 60, z: 17, powered: true }, false)
    expect(running).toEqual(['clocks'])
    sounds.update({ floor: 2, x: 110, z: 16, powered: false }, false)
    expect(running).toEqual([])
    sounds.update({ floor: 0, x: 60, z: 17, powered: false }, false)
    sounds.end()
    expect(running).toEqual([])
  })

  it('holds its breath while something is wrong and goes on afterwards', () => {
    const { running, gain, sounds } = recordLoops()
    const corridor = { floor: 0, x: 60, z: 17, powered: true } as const
    sounds.update(corridor, false)
    const [full] = gain.mock.lastCall!
    sounds.update(corridor, true)
    expect(gain.mock.lastCall![0]).toBe(0)
    sounds.update(corridor, false)
    expect(gain.mock.lastCall![0]).toBe(full)
    expect(running).toEqual(['clocks'])
  })

  it('stops the compressor when someone comes close to the cold room', () => {
    const { running, gain, sounds } = recordLoops()
    const cook = { floor: 0, x: 111, z: 5.5, powered: true }
    sounds.update(cook, false)
    const [full] = gain.mock.lastCall!
    expect(full).toBeGreaterThan(0)
    sounds.update({ ...cook, x: 106 }, false)
    expect(gain.mock.lastCall![0]).toBe(0)
    sounds.update(cook, false)
    expect(gain.mock.lastCall![0]).toBe(full)
    expect(running).toEqual(['fridges'])
  })
})

describe('glimpse', () => {
  const watch = (glimpse: Glimpse, seconds: number, isWatched: boolean) => {
    let hasTurned = false
    for (let time = 0; time < seconds; time += DT) hasTurned = glimpse.hasTurnedAway(DT, isWatched)
    return hasTurned
  }

  it('waits for a real look and then a real turn away', () => {
    const glimpse = new Glimpse()
    expect(watch(glimpse, 10, false)).toBe(false)
    expect(watch(glimpse, 2, true)).toBe(false)
    expect(watch(glimpse, 1, false)).toBe(false)
    expect(watch(glimpse, 3, false)).toBe(true)
    glimpse.forget()
    expect(watch(glimpse, 10, false)).toBe(false)
  })

  it('sees only what is ahead, near and on the same floor', () => {
    const watcher = { floor: 0 as const, x: 0, z: 0, yaw: 0 }
    expect(isLookingAt(watcher, 0, { x: 0, z: 5 })).toBe(true)
    expect(isLookingAt(watcher, 0, { x: 0, z: -5 })).toBe(false)
    expect(isLookingAt(watcher, 0, { x: 0, z: 30 })).toBe(false)
    expect(isLookingAt(watcher, 1, { x: 0, z: 5 })).toBe(false)
  })
})

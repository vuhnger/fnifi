import { describe, expect, it } from 'vitest'
import { createRng } from '../../shared/common/rng.ts'
import type { PlayerStatus } from '../../shared/game/state.ts'
import { moodFor } from '../../src/audio/map/mood.ts'
import { Doubt } from '../../src/game/fear/doubt.ts'
import { easeTension, type Threat } from '../../src/game/fear/threat.ts'

const threat = (change: Partial<Threat> = {}): Threat => ({ place: { floor: 0, x: 0, z: 0 }, distance: 60, isPresent: true, isVisible: false, isSeen: false, isChasing: false, occlusion: 0.65, ...change })
const away = threat()
const close = threat({ distance: 7 })

function feel(doubt: Doubt, seconds: number, real: Threat, night = 3, status: PlayerStatus = 'active') {
  return Array.from({ length: seconds }, () => doubt.feel(1, real, { night, finale: null }, { status }).distance)
}

function approaches(real: Threat, status: PlayerStatus = 'active', night = 3) {
  const doubt = new Doubt(createRng(5))
  return Array.from({ length: 200 }, () => {
    feel(doubt, 1, threat({ isPresent: false }), night)
    return feel(doubt, 1, real, night, status)[0]
  })
}

describe('the heart', () => {
  it('tells the truth on the first two nights', () => {
    for (const night of [1, 2]) {
      expect(new Set(feel(new Doubt(createRng(1)), 900, away, night))).toEqual(new Set([away.distance]))
      expect(new Set(approaches(close, 'active', night))).toEqual(new Set([close.distance]))
    }
  })

  it('sometimes races while he is far away, but is right most of the time', () => {
    const felt = feel(new Doubt(createRng(1)), 3000, away)
    const wrong = felt.filter((distance) => distance < away.distance).length
    expect(wrong).toBeGreaterThan(100)
    expect(wrong).toBeLessThan(600)
  })

  it('can be heard in every false alarm, but never pounds like a chase', () => {
    const doubt = new Doubt(createRng(1))
    const loudest: number[] = []
    let [tension, wasFalse] = [0, false]
    for (let time = 0; time < 3000; time += 0.1) {
      const felt = doubt.feel(0.1, away, { night: 3, finale: null }, { status: 'active' })
      const isFalse = felt.distance < away.distance
      tension = easeTension(tension, felt, 0.1)
      const { heartGain } = moodFor({ night: 3, powered: true, tension, chased: false, floor: 0, x: 0, z: 0, room: 'corridor', stamina: 1, hidden: false }, 0)
      if (isFalse && !wasFalse) loudest.push(0)
      if (isFalse) loudest[loudest.length - 1] = Math.max(loudest[loudest.length - 1], heartGain)
      wasFalse = isFalse
    }
    expect(loudest.length).toBeGreaterThan(15)
    expect(Math.min(...loudest)).toBeGreaterThan(0.15)
    expect(Math.max(...loudest)).toBeLessThan(0.5)
  })

  it('sometimes stays calm when he comes close, but warns most of the time', () => {
    const missed = approaches(close).filter((distance) => distance > close.distance).length
    expect(missed).toBeGreaterThan(30)
    expect(missed).toBeLessThan(90)
  })

  it('stays wrong about the same visit until he has gone', () => {
    const doubt = new Doubt(() => 0)
    expect(new Set(feel(doubt, 60, close)).size).toBe(1)
  })

  it('never stays calm in a chase, in plain sight or in a locker', () => {
    for (const change of [{ isChasing: true }, { isVisible: true }]) expect(new Set(approaches(threat({ distance: 7, ...change })))).toEqual(new Set([7]))
    expect(new Set(approaches(close, 'hidden'))).toEqual(new Set([7]))
  })

  it('invents nothing before he has arrived', () => {
    expect(new Set(feel(new Doubt(createRng(1)), 900, threat({ isPresent: false, distance: 99 })))).toEqual(new Set([99]))
  })
})

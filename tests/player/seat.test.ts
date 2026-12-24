import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findSeat, forgetSeat, keepSeat, parseSeats } from '../../src/game/session/seat.ts'
import { createStorage } from '../support/storage.ts'

it('keeps only whole seats and never more than a few', () => {
  const seat = { code: 'ABCDEF', token: 'secret' }
  expect(parseSeats(null)).toEqual([])
  expect(parseSeats('{')).toEqual([])
  expect(parseSeats('{"code":"ABCDEF"}')).toEqual([])
  expect(parseSeats(JSON.stringify([null, { code: 'ABCDEF' }, seat]))).toEqual([seat])
  expect(parseSeats(JSON.stringify(Array(9).fill(seat)))).toHaveLength(4)
})

describe('a kept seat', () => {
  const [mine, other] = [{ code: 'ABCDEF', token: 'mine' }, { code: 'GHJKLM', token: 'other' }]
  let held: Map<string, Promise<void>>

  beforeEach(() => {
    held = new Map()
    vi.stubGlobal('localStorage', createStorage())
    vi.stubGlobal('navigator', {
      locks: {
        query: () => Promise.resolve({ held: [...held.keys()].map((name) => ({ name })) }),
        request: (name: string, hold: () => Promise<void>) => {
          const done = hold().then(() => void held.delete(name))
          held.set(name, done)
          return done
        },
      },
    })
  })

  afterEach(() => {
    forgetSeat()
    vi.unstubAllGlobals()
  })

  it('is taken while its tab is open and free once the tab is gone', async () => {
    keepSeat(mine)
    expect(await findSeat(mine.code)).toBeNull()
    held.clear()
    expect(await findSeat(mine.code)).toEqual(mine)
    expect(await findSeat(other.code)).toBeNull()
  })

  it('lets go of the old seat when the player sits down elsewhere', async () => {
    keepSeat(mine)
    const released = held.get(mine.token)
    keepSeat(other)
    await released
    expect(await findSeat(mine.code)).toEqual(mine)
    expect(await findSeat(other.code)).toBeNull()
  })

  it('is gone after the player leaves', async () => {
    keepSeat(mine)
    const released = held.get(mine.token)
    forgetSeat()
    await released
    expect(await findSeat(mine.code)).toBeNull()
  })

  it('is simply not there in a browser that refuses to store anything', async () => {
    vi.stubGlobal('localStorage', createStorage({ isBlocked: true }))
    keepSeat(mine)
    held.clear()
    expect(await findSeat(mine.code)).toBeNull()
  })
})

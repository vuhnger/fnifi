import { afterEach, describe, expect, it, vi } from 'vitest'
import { TRACKING_ORIGIN } from '../../shared/game/protocol.ts'
import { createTracker } from '../../src/game/session/tracking.ts'

const stubFetch = () => {
  const send = vi.fn<typeof fetch>(() => Promise.reject(new Error('offline')))
  vi.stubGlobal('fetch', send)
  return send
}

afterEach(() => vi.unstubAllGlobals())

describe('player counting', () => {
  it('sends nothing without a key', () => {
    const send = stubFetch()
    createTracker(undefined)('opened')
    expect(send).not.toHaveBeenCalled()
  })

  it('counts one visit without a profile or location, and survives being offline', () => {
    const send = stubFetch()
    const track = createTracker('phc_test')
    track('opened')
    track('night started', { night: 2, players: 3 })
    const [first, second] = send.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))
    expect(send.mock.calls[0][0]).toBe(`${TRACKING_ORIGIN}/i/v0/e/`)
    expect(first.distinct_id).toBe(second.distinct_id)
    expect(second).toMatchObject({ event: 'night started', properties: { night: 2, players: 3, $process_person_profile: false, $geoip_disable: true } })
  })
})

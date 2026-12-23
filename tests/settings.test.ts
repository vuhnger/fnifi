import { describe, expect, it } from 'vitest'
import { parseSettings } from '../src/game/settings.ts'

const defaults = { quality: () => 'low' as const, calm: true }
const read = (value: unknown) => parseSettings(JSON.stringify(value), defaults)

describe('saved settings', () => {
  it('falls back to the detected defaults when nothing usable is stored', () => {
    const fresh = { name: '', volume: 0.8, sensitivity: 1, quality: 'low', calm: true, captions: true, night: 1 }
    for (const raw of [null, '', '{broken', 'null', '7', '[]']) expect(parseSettings(raw, defaults)).toEqual(fresh)
  })

  it('keeps everything that was saved', () => {
    const saved = { name: 'Ada', volume: 0, sensitivity: 2.5, quality: 'high', calm: false, captions: false, night: 4 }
    expect(read(saved)).toEqual(saved)
  })

  it('repairs values that are out of range or of the wrong type', () => {
    expect(read({ name: 'x'.repeat(80), volume: 9, sensitivity: '3', quality: 'ultra', calm: 'yes', captions: 0, night: 99 }))
      .toEqual({ name: 'x'.repeat(16), volume: 0.8, sensitivity: 1, quality: 'low', calm: true, captions: true, night: 1 })
    expect(read({ night: 2.6 }).night).toBe(3)
  })
})

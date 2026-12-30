import { afterEach, describe, expect, it, vi } from 'vitest'
import { lookSchema } from '../../shared/game/protocol.ts'
import { defaultBindings } from '../../src/game/player/bindings.ts'
import { getSavedProgress, loadSettings, passNight, parseSettings, saveSettings } from '../../src/game/session/settings.ts'
import { createStorage } from '../support/storage.ts'
import { LAST_NIGHT } from '../../shared/game/nights.ts'

const defaults = { calm: true }
const read = (value: unknown) => parseSettings(JSON.stringify(value), defaults)

describe('saved settings', () => {
  afterEach(() => void vi.unstubAllGlobals())

  it('falls back to the detected defaults when nothing usable is stored', () => {
    const fresh = { name: '', volume: 0.8, sensitivity: 1, hudSize: 1, quality: 'auto', frames: 60, calm: true, captions: true, voice: true, hasSeenIntro: false, mode: 'nights', night: 1, reached: 1, lottery: { night: 1, reached: 1 }, bindings: defaultBindings }
    for (const raw of [null, '', '{broken', 'null', '7', '[]']) {
      const { look, ...rest } = parseSettings(raw, defaults)
      expect(rest).toEqual(fresh)
      expect(lookSchema.parse(look)).toEqual(look)
    }
  })

  it('keeps everything that was saved', () => {
    const saved = { name: 'Ada', volume: 0, sensitivity: 2.5, hudSize: 1.25, quality: 'high', frames: 30, calm: false, captions: false, voice: false, hasSeenIntro: true, mode: 'lottery', night: 4, reached: 11, lottery: { night: 2, reached: 6 }, look: { figure: 2, costume: 3, skin: 3, hair: 4, beard: 2, glasses: 1, headwear: 1, jacket: 6, trousers: 5, bag: 1 }, bindings: { ...defaultBindings, sprint: 'KeyC', crouch: 'Shift' } }
    expect(read(saved)).toEqual(saved)
  })

  it('upgrades a look saved before costumes', () => {
    const look = { figure: 2, skin: 3, hair: 4, headwear: 1, jacket: 6, trousers: 5, bag: 1 }
    expect(read({ look }).look).toEqual({ ...look, costume: 0, beard: 0, glasses: 0 })
  })

  it('loads settings saved before the HUD had a size', () => expect(read({ name: 'Ada', volume: 0.3 })).toMatchObject({ name: 'Ada', volume: 0.3, hudSize: 1 }))

  it.each([[0.79, 1], [0.8, 0.8], [1.5, 1.5], [1.51, 1], ['1.2', 1], [null, 1]])('reads a HUD size of %s as %s', (hudSize, size) => expect(read({ hudSize }).hudSize).toBe(size))

  it('repairs values that are out of range or of the wrong type', () => {
    const { look, ...rest } = read({ name: 'x'.repeat(80), volume: 9, sensitivity: '3', quality: 'ultra', frames: 45, calm: 'yes', captions: 0, voice: 'yes', mode: 'roulette', night: 99, lottery: 'x', look: { figure: 40 }, bindings: 7 })
    expect(lookSchema.parse(look)).toEqual(look)
    expect(rest)
      .toEqual({ name: 'x'.repeat(16), volume: 0.8, sensitivity: 1, hudSize: 1, quality: 'auto', frames: 60, calm: true, captions: true, voice: true, hasSeenIntro: false, mode: 'nights', night: 1, reached: 1, lottery: { night: 1, reached: 1 }, bindings: defaultBindings })
    expect(read({ night: 2.6 }).night).toBe(3)
    expect([LAST_NIGHT, LAST_NIGHT + 1].map((night) => read({ night }).night)).toEqual([LAST_NIGHT, 1])
  })

  it('take the furthest night of an older version from the night it was on', () => {
    expect(read({ night: 7 })).toMatchObject({ night: 7, reached: 7 })
    expect(read({ night: 3, reached: 12 })).toMatchObject({ night: 3, reached: 12 })
    for (const reached of [2, LAST_NIGHT + 1, '9', null]) expect(read({ night: 4, reached })).toMatchObject({ night: 4, reached: 4 })
  })

  it.each([
    { from: { night: 1, reached: 1 }, night: 1, isAlone: true, to: { night: 2, reached: 2 } },
    { from: { night: 3, reached: 12 }, night: 3, isAlone: true, to: { night: 4, reached: 12 } },
    { from: { night: 10, reached: 10 }, night: 2, isAlone: false, to: { night: 10, reached: 10 } },
    { from: { night: 1, reached: 1 }, night: 9, isAlone: false, to: { night: 10, reached: 10 } },
    { from: { night: LAST_NIGHT, reached: LAST_NIGHT }, night: LAST_NIGHT, isAlone: false, to: { night: 1, reached: LAST_NIGHT } },
  ])('go from $from to $to after night $night', ({ from, night, isAlone, to }) => {
    const settings = { ...from }
    passNight(settings, night, isAlone)
    expect(settings).toEqual(to)
  })

  it('keep the progress of each game apart', () => {
    const settings = read({ night: 9, reached: 9 })
    passNight(getSavedProgress(settings, 'lottery'), 1, true)
    expect(settings).toMatchObject({ night: 9, reached: 9, lottery: { night: 2, reached: 2 } })
    passNight(getSavedProgress(settings, 'nights'), 9, true)
    expect(settings).toMatchObject({ night: 10, reached: 10, lottery: { night: 2, reached: 2 } })
  })

  it('come back the next time, or start afresh when the browser refuses to store them', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    for (const isBlocked of [false, true]) {
      vi.stubGlobal('localStorage', createStorage({ isBlocked }))
      expect(loadSettings()).toMatchObject({ name: '', calm: true })
      saveSettings({ ...loadSettings(), name: 'Ada', calm: false })
      expect(loadSettings()).toMatchObject(isBlocked ? { name: '', calm: true } : { name: 'Ada', calm: false })
    }
  })
})

import { expect, test } from 'vitest'
import { cues, TRAILER_SECONDS } from '../../tools/trailer/cues.ts'
import { FRAMES_PER_SECOND, shots, getStart } from '../../tools/trailer/shots.ts'
import { loopNames } from '../../src/audio/engine/synth.ts'

test('every shot starts on a whole frame', () => {
  for (const { name } of shots) expect(getStart(name) * FRAMES_PER_SECOND % 1, name).toBe(0)
})

test('every sound starts inside the trailer', () => {
  for (const { sound, start, seconds = 0 } of cues) {
    expect(start, sound).toBeGreaterThanOrEqual(0)
    expect(start + seconds, sound).toBeLessThanOrEqual(TRAILER_SECONDS)
  }
})

test('sounds that loop have a length and the others play once', () => {
  for (const { sound, seconds } of cues) expect(seconds !== undefined, sound).toBe(loopNames.some((name) => name === sound))
})

test('a single bottle is all that is heard between the chase and the title', () => {
  expect(cues.filter(({ start }) => start >= getStart('silence') && start < getStart('title')).map(({ sound }) => sound)).toEqual(['clink'])
})

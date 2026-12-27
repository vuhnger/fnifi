import { describe, expect, it } from 'vitest'
import { CLIP_LENGTH, CLIP_RATE, CLIP_SECONDS } from '../../shared/game/protocol.ts'
import { decodeClip, encodeClip } from '../../src/audio/player/clips.ts'
import { Clips } from '../../src/game/session/clips.ts'

const LENGTH = CLIP_SECONDS * CLIP_RATE
const hum = (length: number, gain: number) => Float32Array.from({ length }, (_, i) => gain * Math.sin(i / 8))

describe('a recorded clip', () => {
  it.each([
    ['short', LENGTH / 2],
    ['exact', LENGTH],
    ['long', LENGTH + 500],
  ])('has one size when the recording is %s', (_, length) => {
    const clip = encodeClip(hum(length, 0.2))!
    expect(clip).toHaveLength(CLIP_LENGTH)
    expect(decodeClip(clip)).toHaveLength(LENGTH)
  })

  it('keeps the sound at full volume and ends in silence', () => {
    const heard = decodeClip(encodeClip(hum(LENGTH, 0.2))!)
    for (let i = 0; i < LENGTH / 2; i += 37) expect(heard[i]).toBeCloseTo(Math.sin(i / 8), 1)
    expect(heard.at(-1)).toBeCloseTo(0, 1)
    expect(decodeClip(encodeClip(hum(LENGTH / 2, 0.2))!).subarray(LENGTH / 2).every((value) => value === 0)).toBe(true)
  })

  it.each([
    ['nothing', new Float32Array(0)],
    ['silence', new Float32Array(LENGTH)],
    ['room noise', hum(LENGTH, 0.005)],
    ['a broken recording', new Float32Array(LENGTH).fill(NaN)],
  ])('is not made from %s', (_, samples) => {
    expect(encodeClip(samples)).toBeNull()
  })
})

describe('kept clips', () => {
  it('hold only the newest per player and shout', () => {
    const clips = new Clips()
    clips.keep('a', 'come', 'first')
    clips.keep('a', 'come', 'second')
    clips.keep('b', 'help', 'other')
    expect([clips.find('a', 'come'), clips.find('a', 'help'), clips.find('b', 'help')]).toEqual(['second', null, 'other'])
  })
})

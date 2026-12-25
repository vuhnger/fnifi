import { describe, expect, it } from 'vitest'
import { emotes } from '../../shared/player/emotes.ts'
import { EmoteWheel, WHEEL_SLICE } from '../../src/game/player/emoteWheel.ts'

function openWheel(...moves: [number, number][]) {
  const wheel = new EmoteWheel()
  wheel.open()
  for (const move of moves) wheel.move(...move)
  return wheel
}

describe('EmoteWheel', () => {
  it.each(emotes.map((emote, index) => [emote, index * WHEEL_SLICE] as const))('picks %s in its own direction', (emote, angle) => {
    for (const offset of [-0.45, 0, 0.45]) {
      const direction = angle + offset * WHEEL_SLICE
      expect(openWheel([-60 * Math.cos(direction), -60 * Math.sin(direction)]).close()).toBe(emote)
    }
  })

  it.each<[string, [number, number][]]>([['untouched', []], ['barely moved', [[8, -8]]], ['moved back', [[60, 0], [-60, 0]]]])('picks nothing when %s', (_, moves) => {
    expect(openWheel(...moves).close()).toBeNull()
  })

  it('reaches the other side after a long throw', () => {
    expect(openWheel([5000, 0], [-180, 0]).pointed).toBe(emotes[0])
  })

  it('stays shut until opened and starts afresh', () => {
    const wheel = new EmoteWheel()
    wheel.move(90, 0)
    expect(wheel.pointer).toBeNull()
    expect(wheel.close()).toBeNull()
    wheel.open()
    wheel.move(90, 0)
    expect(wheel.close()).not.toBeNull()
    expect(wheel.close()).toBeNull()
    wheel.open()
    expect(wheel.pointed).toBeNull()
  })
})

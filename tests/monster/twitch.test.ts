import { expect, test } from 'vitest'
import { twitch } from '../../src/render/monster/twitch.ts'

test('the head stays within a neck-breaking but bounded angle', () => {
  for (let time = 0; time < 300; time += 0.01) {
    const { roll, nod } = twitch(time)
    expect(Math.abs(roll)).toBeLessThan(0.75)
    expect(Math.abs(nod)).toBeLessThan(0.05)
  }
})

test('the head snaps over within a tenth of a second and then holds still', () => {
  let snaps = 0
  for (let beat = 1; beat < 60; beat++) {
    const before = twitch(beat * 1.7 - 0.01).roll
    const after = twitch(beat * 1.7 + 0.1).roll
    const later = twitch(beat * 1.7 + 1.5).roll
    if (Math.abs(after - before) > 0.2) snaps++
    expect(Math.abs(later - after)).toBeLessThan(0.05)
  }
  expect(snaps).toBeGreaterThan(5)
})

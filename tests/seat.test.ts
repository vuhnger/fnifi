import { expect, it } from 'vitest'
import { parseSeats } from '../src/game/seat.ts'

it('keeps only whole seats and never more than a few', () => {
  const seat = { code: 'ABCDEF', token: 'secret' }
  expect(parseSeats(null)).toEqual([])
  expect(parseSeats('{')).toEqual([])
  expect(parseSeats('{"code":"ABCDEF"}')).toEqual([])
  expect(parseSeats(JSON.stringify([null, { code: 'ABCDEF' }, seat]))).toEqual([seat])
  expect(parseSeats(JSON.stringify(Array(9).fill(seat)))).toHaveLength(4)
})

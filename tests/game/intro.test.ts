import { expect, test } from 'vitest'
import { heightAt, roomAt } from '../../shared/map/building.ts'
import { beds, hits } from '../../src/game/intro/cues.ts'
import { INTRO_SECONDS, shotAt, shots, getShotStart } from '../../src/game/intro/shots.ts'
import { LOCKER, PHONE } from '../../src/game/intro/spots.ts'
import { takes } from '../../src/game/intro/takes.ts'
import { strings } from '../../src/locales/strings.ts'

test('every moment of the film belongs to one shot', () => {
  for (const { name, seconds } of shots) {
    expect(shotAt(getShotStart(name))).toMatchObject({ name, age: 0 })
    expect(shotAt(getShotStart(name) + seconds - 0.01).name).toBe(name)
  }
  expect(INTRO_SECONDS).toBeLessThan(50)
})

test('every shot has a caption that can be read before the cut', () => {
  for (const { name, seconds } of shots) expect(strings.intro.captions[name].split(' ').length / 4, name).toBeLessThan(seconds - 1)
})

test('sounds play in order and stop before the night starts', () => {
  expect(hits.map(({ start }) => start)).toEqual(hits.map(({ start }) => start).sort((a, b) => a - b))
  for (const { sound, start } of hits) expect(start, sound).toBeLessThan(INTRO_SECONDS)
  for (const { sound, start, seconds } of beds) expect(start + seconds, sound).toBeLessThanOrEqual(INTRO_SECONDS)
})

test('the phone and the locker in the film exist in the building', () => {
  expect(PHONE).toMatchObject({ floor: 0, room: 'reception' })
  expect(LOCKER).toMatchObject({ floor: 0, yaw: 0 })
})

test('the camera stands on a floor inside the building in every shot but the first', () => {
  for (const [name, { x, z }] of Object.entries(takes)) {
    expect(roomAt(0, x, z) !== null, name).toBe(name !== 'outside')
    expect(heightAt(0, x, z), name).toBe(0)
  }
})

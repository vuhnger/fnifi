import { describe, expect, it } from 'vitest'
import { createRng } from '../../shared/common/rng.ts'
import { oneShotNames } from '../../src/audio/engine/synth.ts'
import { DeathDeck, deathSounds } from '../../src/game/cues/deaths.ts'
import { deathNames, deathOf } from '../../src/render/monster/deaths/deaths.ts'
import { chooseYaw } from '../../src/render/monster/deaths/deathStage.ts'
import { FACE_SECONDS } from '../../src/render/monster/scares.ts'

const FRAME = 1 / 120

function countFlashes(light: (time: number) => number, from: number) {
  let flashes = 0
  for (let time = from; time < from + 1; time += FRAME) if (light(time) > 0.1 && light(time - FRAME) <= 0.1) flashes++
  return flashes
}

describe('deaths', () => {
  it('has at least ten', () => expect(deathNames.length).toBeGreaterThanOrEqual(10))

  it('shows every death once before any comes back', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const deck = new DeathDeck(createRng(seed))
      const drawn = Array.from({ length: deathNames.length * 3 }, () => deck.draw())
      for (let round = 0; round < 3; round++) expect(new Set(drawn.slice(round * deathNames.length, (round + 1) * deathNames.length)).size).toBe(deathNames.length)
      drawn.forEach((name, index) => expect(name).not.toBe(drawn[index + 1]))
    }
  })

  it('uses at least five new screams besides the first one', () => {
    const screams = new Set(deathNames.map((name) => deathSounds[name].scream))
    screams.delete('scream')
    expect(screams.size).toBeGreaterThanOrEqual(5)
  })

  it.each(deathNames)('%s names existing sounds, hits in time and flashes at most three times a second', (name) => {
    const { before, scream } = deathSounds[name]
    const { hit, worst, light = () => 1 } = deathOf(name)
    expect(oneShotNames).toContain(scream)
    if (before) expect(oneShotNames).toContain(before)
    expect(hit).toBeLessThan(FACE_SECONDS - 0.5)
    expect(worst).toBeLessThan(FACE_SECONDS)
    for (let from = 0; from < FACE_SECONDS - 1; from += 0.1) expect(countFlashes(light, from)).toBeLessThanOrEqual(3)
  })
})

describe('chooseYaw', () => {
  it('keeps the view when there is room', () => expect(chooseYaw(0.4, 2, () => 3)).toBe(0.4))

  it('turns to the nearest free direction', () => expect(Math.abs(chooseYaw(0, 2, (yaw) => (Math.abs(yaw) > 0.9 ? 3 : 0.5)))).toBeCloseTo(Math.PI / 3))

  it('takes the most open direction when none has room', () => expect(chooseYaw(0, 9, (yaw) => (Math.abs(yaw - Math.PI / 6) < 0.01 ? 2 : 1))).toBeCloseTo(Math.PI / 6))
})

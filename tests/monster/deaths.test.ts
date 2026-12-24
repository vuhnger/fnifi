import { describe, expect, it } from 'vitest'
import { OPERATION_MERCY_SECONDS, OPERATION_SECONDS, SURGEON_NIGHT } from '../../shared/game/rules.ts'
import { teamOf } from '../support/team.ts'
import { createRng } from '../../shared/common/rng.ts'
import { oneShotNames } from '../../src/audio/engine/synth.ts'
import { DeathDeck, deathSounds, surgerySounds } from '../../src/game/cues/deaths.ts'
import { deathNames, deathOf } from '../../src/render/monster/deaths/deaths.ts'
import { chooseYaw } from '../../src/render/monster/deaths/deathStage.ts'
import { joltAt, plungeAt, struggleAt, surgeryLight } from '../../src/render/monster/deaths/surgery.ts'
import { CUT, DARK_AT, FALL_SECONDS, LOWER, PULL, STRIKES, STROKES, WASH } from '../../src/render/monster/deaths/surgeryTimes.ts'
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

describe('the operation', () => {
  it('ends before a spared player gets up', () => {
    const { sim } = teamOf(1, 1, SURGEON_NIGHT)
    const [player] = sim.standing()
    sim.capture(player)
    expect(player.recovering).toBe(true)
    expect(player.bleed).toBe(OPERATION_MERCY_SECONDS)
    expect(player.bleed).toBeGreaterThan(OPERATION_SECONDS)
  })

  it('stabs the face, washes the blood away, then cuts and pulls, all before the scene ends', () => {
    const moments = [FALL_SECONDS, ...STRIKES, WASH.from, ...STROKES.flatMap(({ from, to }) => [from, to]), WASH.to, LOWER.from, LOWER.to, CUT.from, CUT.to, PULL.from, PULL.to, DARK_AT, OPERATION_SECONDS]
    expect(moments).toEqual(moments.toSorted((a, b) => a - b))
  })

  it('never pauses between the stabs and only gets faster', () => {
    const gaps = STRIKES.slice(1).map((at, index) => at - STRIKES[index])
    expect(Math.max(...gaps)).toBeLessThan(0.5)
    gaps.slice(1).forEach((gap, index) => expect(gap).toBeLessThan(gaps[index]))
  })

  it('has the knife all the way in at every strike and out between them', () => {
    STRIKES.forEach((at, index) => {
      expect(plungeAt(at)).toBeCloseTo(1)
      const next = STRIKES[index + 1]
      if (next) expect(Math.min(...Array.from({ length: 20 }, (_, step) => plungeAt(at + ((next - at) * step) / 20)))).toBeLessThan(0.1)
    })
  })

  it('lets the player twist away to both sides during the stabs and go limp after them', () => {
    const turns = Array.from({ length: 140 }, (_, step) => struggleAt(STRIKES[0] + step * 0.05))
    expect(Math.max(...turns)).toBeGreaterThan(0.3)
    expect(Math.min(...turns)).toBeLessThan(-0.3)
    expect(Math.abs(struggleAt(WASH.from))).toBeCloseTo(0)
    expect(Math.abs(struggleAt(FALL_SECONDS))).toBeCloseTo(0)
  })

  it('jolts the view at every strike and never before the first', () => {
    expect(joltAt(STRIKES[0] - 0.01)).toBe(0)
    for (const at of STRIKES) expect(joltAt(at)).toBeCloseTo(1)
    expect(joltAt(WASH.to)).toBeLessThan(0.01)
  })

  it('flashes at most three times a second', () => {
    for (let from = 0; from < OPERATION_SECONDS; from += 0.1) expect(countFlashes(surgeryLight, from)).toBeLessThanOrEqual(3)
  })

  it('gives the Surgeon no voice', () => {
    const heard = new Set(surgerySounds.map(([name]) => name))
    expect([...heard].toSorted()).toEqual(['bookDrop', 'heartbeat', 'stab', 'stingerDrop', 'tapRun', 'tearing', 'wetClicks'])
  })

  it('is heard at every strike', () => {
    const stabs = surgerySounds.filter(([name]) => name === 'stab').map(([, wait]) => wait)
    expect(stabs).toHaveLength(STRIKES.length)
    stabs.forEach((wait, index) => expect(Math.abs(wait - STRIKES[index])).toBeLessThan(0.05))
    for (const [name, wait] of surgerySounds) {
      expect(oneShotNames).toContain(name)
      expect(wait).toBeLessThan(OPERATION_SECONDS)
    }
  })
})

describe('chooseYaw', () => {
  it('keeps the view when there is room', () => expect(chooseYaw(0.4, 2, () => 3)).toBe(0.4))

  it('turns to the nearest free direction', () => expect(Math.abs(chooseYaw(0, 2, (yaw) => (Math.abs(yaw) > 0.9 ? 3 : 0.5)))).toBeCloseTo(Math.PI / 3))

  it('takes the most open direction when none has room', () => expect(chooseYaw(0, 9, (yaw) => (Math.abs(yaw - Math.PI / 6) < 0.01 ? 2 : 1))).toBeCloseTo(Math.PI / 6))
})

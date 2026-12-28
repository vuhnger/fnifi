import { describe, expect, it } from 'vitest'
import { getQuota } from '../../shared/game/nights.ts'
import { ANGER, enrage } from '../../shared/game/rules.ts'
import { nightRules } from '../support/nights.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { tick } from '../support/bot.ts'
import { createTeam } from '../support/team.ts'
import { LOBBY } from '../support/places.ts'

const QUOTA = getQuota(1, 1)
const keys = Object.keys(ANGER.growth) as (keyof typeof ANGER.growth)[]

function secondsUntilChase(deposited: number, seed: number) {
  const { sim } = createTeam(1, seed, 1)
  const [player] = sim.standing()
  player.body = { ...LOBBY, z: LOBBY.z + 5 }
  sim.deposited = deposited
  sim.monster.place(LOBBY, false)
  Object.assign(sim.monster, { yaw: 0, state: 'idle', pause: 60 })
  let seconds = 0
  while (sim.monster.state !== 'chase' && seconds < 30) {
    tick(sim, 0.05)
    seconds += 0.05
  }
  return seconds
}

function linesAfter(deposited: number) {
  const { sim } = createTeam(1, 5, 1)
  const [player] = sim.standing()
  player.status = 'hidden'
  sim.deposited = deposited
  sim.monster.place(LOBBY, false)
  sim.drain()
  tick(sim, 400)
  return sim.drain().flatMap((event: GameEvent) => (event.type === 'voice' && (event.line === 'mutter' || event.line === 'rage') ? [event.line] : []))
}

describe('his anger', () => {
  it('grows with every bottle, from the ordinary night', () => {
    for (const rules of nightRules) {
      expect(enrage(rules, 0)).toEqual(rules)
      for (const key of keys) {
        const values = [0, 0.25, 0.5, 0.75, 1].map((anger) => enrage(rules, anger)[key])
        expect(values).toEqual(values.toSorted((a, b) => (key === 'noticeSeconds' ? b - a : a - b)))
        expect(new Set(values).size).toBe(values.length)
      }
    }
  })

  it('makes him notice a player sooner when only one bottle is left', () => {
    const [first, last] = [0, QUOTA - 1].map((deposited) => [1, 2, 3].reduce((sum, seed) => sum + secondsUntilChase(deposited, seed), 0))
    expect(first).toBeLessThan(90)
    expect(last).toBeLessThan(first)
  })

  it('turns his counting into screams', () => {
    const [calm, furious] = [linesAfter(0), linesAfter(QUOTA)]
    expect(new Set(calm)).toEqual(new Set(['mutter']))
    expect(new Set(furious)).toEqual(new Set(['rage']))
    expect(furious.length).toBeGreaterThan(calm.length)
  })
})

import { describe, expect, it } from 'vitest'
import { EXIT, NEST } from '../../shared/map/building.ts'
import { type NightRules, isBottleNight, nightOn, getRules, getQuota, lastKnownNight } from '../../shared/game/nights.ts'
import { FALSE_ENDING_SECONDS } from '../../shared/game/rules.ts'
import { forms } from '../../shared/monster/forms.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { finaleStages } from '../../shared/game/state.ts'
import { createPlan } from '../../shared/objectives/plays.ts'
import { createRng } from '../../shared/common/rng.ts'
import { tick, unlockEntrance } from '../support/bot.ts'
import { nightRules, bottleNights, SHARED_NIGHT, FIGHT_NIGHT, SURGEON_NIGHT, LECTURER_NIGHT } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'

function leave(sim: Simulation) {
  for (const player of [...sim.standing()]) {
    player.body = { ...EXIT }
    sim.act(player.id, { type: 'exit' })
  }
}

function winBottles(sim: Simulation) {
  leave(sim)
  expect(sim.phase).toBe('playing')
  unlockEntrance(sim)
  leave(sim)
}

describe('the nights from the fight to the ninth', () => {
  it.each(teamSizes)('follow each other for %i', (size) => {
    const { sim } = createTeam(size, 1, FIGHT_NIGHT)
    const [carrier] = sim.standing()
    Object.assign(carrier, { bag: ['last'], body: { ...NEST } })
    sim.act(carrier.id, { type: 'nest' })
    expect(sim.snapshot()).toMatchObject({ phase: 'ending', night: FIGHT_NIGHT, ending: 'home' })
    tick(sim, FALSE_ENDING_SECONDS + 0.5)
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SURGEON_NIGHT })
    for (let stage = 0; stage < 3; stage++) sim.finale!.next()
    leave(sim)
    expect(sim.snapshot()).toMatchObject({ phase: 'won', night: SURGEON_NIGHT, ending: null })
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: 7, quota: getQuota(7, size), surgeon: null, finale: null })
    winBottles(sim)
    expect(sim.snapshot()).toMatchObject({ phase: 'won', night: 7, ending: null })
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: SHARED_NIGHT, quota: 0, finale: { foe: 'both', stage: 0 } })
    for (let stage = 1; stage < finaleStages.both.length; stage++) {
      leave(sim)
      expect(sim.phase).toBe('playing')
      sim.finale!.next()
    }
    leave(sim)
    expect(sim.snapshot()).toMatchObject({ phase: 'won', night: SHARED_NIGHT, ending: null })
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: LECTURER_NIGHT, quota: 0, surgeon: null, finale: { foe: 'lecturer', stage: 0 } })
  })

  it('keep the later nights secret until the false ending has broken', () => {
    expect([1, FIGHT_NIGHT, SURGEON_NIGHT, SHARED_NIGHT].map(lastKnownNight)).toEqual([FIGHT_NIGHT, FIGHT_NIGHT, 9, 9])
  })
})

describe('the seventh night', () => {
  it.each([1, 3])('is played again after a loss by %i', (size) => {
    const { sim } = createTeam(size, 1, 7)
    sim.credit(2)
    sim.mercy = true
    for (const player of sim.standing()) sim.capture(player)
    expect(sim.snapshot()).toMatchObject({ phase: 'lost', night: 7 })
    sim.proceed('p0')
    expect(sim.snapshot()).toMatchObject({ phase: 'playing', night: 7, deposited: 0, quota: getQuota(7, size), finale: null })
  })

  it('is at least as hard as the fifth in every number, for every team', () => {
    const softer: (keyof NightRules)[] = ['arrival', 'noticeSeconds']
    const harder: (keyof NightRules)[] = ['walk', 'run', 'patrolRide', 'ride', 'sight', 'hearing', 'lockerChance', 'searchSeconds']
    const pairs = [[nightRules[6], nightRules[4]], ...teamSizes.map((size) => [getRules(7, size), getRules(FIGHT_NIGHT, size)])]
    for (const [seventh, fifth] of pairs) {
      for (const rule of softer) expect(seventh[rule], rule).toBeLessThanOrEqual(fifth[rule] as number)
      for (const rule of harder) expect(seventh[rule], rule).toBeGreaterThan(fifth[rule] as number)
      for (const end of [0, 1]) expect(seventh.scareGap[end]).toBeLessThan(fifth.scareGap[end])
      expect(seventh).toMatchObject({ rush: true, thief: true })
    }
    expect(getRules(7, 1).run).toBeLessThan(getRules(7, 5).run)
  })

  it('brings every form of Pantemannen and three objectives', () => {
    expect(nightOn(7).forms).toEqual(forms)
    for (let seed = 1; seed <= 20; seed++) expect(new Set(createPlan(createRng(seed), 7)).size).toBe(3)
  })

  it('loses the power again and again, starting before the fifth night does', () => {
    const { sim } = createTeam(1, 1, 7)
    sim.monster.arrive = () => undefined
    const failures: number[] = []
    tick(sim, 400, () => {
      if (sim.powered) return
      failures.push(sim.elapsed)
      sim.setPower(true)
    })
    expect(failures.length).toBe(3)
    expect(failures[0]).toBeLessThan(getRules(FIGHT_NIGHT, 1).blackouts[0])
  })
})

it('counts no night with only a fight as a night for bottles', () => {
  expect(bottleNights.slice(0, 7)).toEqual([1, 2, 3, 4, 5, 7, 10])
  expect([SURGEON_NIGHT, SHARED_NIGHT, LECTURER_NIGHT].map(isBottleNight)).toEqual([false, false, false])
})

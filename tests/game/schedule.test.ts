import { describe, expect, it } from 'vitest'
import type { Simulation } from '../../shared/game/simulation.ts'
import { EXIT, NEST } from '../../shared/map/building.ts'
import { FALSE_ENDING_SECONDS } from '../../shared/game/rules.ts'
import { LAST_NIGHT, isBottleNight, lastKnownNight, nightOn, getQuota, getRules } from '../../shared/game/nights.ts'
import { finaleStages } from '../../shared/game/state.ts'
import { tick, unlockEntrance } from '../support/bot.ts'
import { bottleNights, nights } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { fights } from '../../shared/objectives/fights.ts'

const FALSE_ENDINGS = [5, 9]
const LATE = bottleNights.filter((night) => night > 8)

function walkOut(sim: Simulation) {
  for (const player of [...sim.standing()]) {
    player.body = { ...EXIT }
    sim.act(player.id, { type: 'exit' })
  }
}

function endFight(sim: Simulation) {
  if (sim.finale!.foe === 'visit') sim.finale = fights.toddler(sim)
  const { foe } = sim.finale!.view()
  for (let stage = 1; stage < finaleStages[foe].length; stage++) sim.finale!.next()
  if (foe !== 'pantemannen') return walkOut(sim)
  const [carrier] = sim.standing()
  Object.assign(carrier, { bag: ['last'], body: { ...NEST } })
  sim.act(carrier.id, { type: 'nest' })
}

function win(sim: Simulation) {
  if (isBottleNight(sim.night)) {
    sim.objectives.plan = []
    sim.credit(sim.quota)
    unlockEntrance(sim)
    if (!sim.finale) return walkOut(sim)
  }
  endFight(sim)
}

describe('thirty nights', () => {
  it.each([1, 3, 7])('can be played from the first to the last by %i', (size) => {
    const { sim } = createTeam(size, 1, 1)
    for (const night of nights) {
      expect(sim.snapshot()).toMatchObject({ phase: 'playing', night, quota: getQuota(night, size) })
      win(sim)
      const hasEnding = night === LAST_NIGHT || FALSE_ENDINGS.includes(night)
      expect(sim.phase, `night ${night}`).toBe(hasEnding ? 'ending' : 'won')
      if (FALSE_ENDINGS.includes(night)) tick(sim, FALSE_ENDING_SECONDS + 0.5)
      else if (night < LAST_NIGHT) sim.proceed('p0')
    }
    tick(sim, FALSE_ENDING_SECONDS * 2)
    expect(sim.snapshot()).toMatchObject({ phase: 'ending', night: 30, ending: 'daylight' })
    sim.proceed('p0')
    expect(sim.phase).toBe('lobby')
  })

  it('put the fights where they belong and leave the rest to the bottles', () => {
    const fights = nights.filter((night) => nightOn(night).kind !== 'bottles').map((night) => [night, nightOn(night).kind])
    expect(fights).toEqual([[5, 'pantemannen'], [6, 'surgeon'], [8, 'both'], [9, 'lecturer'], [12, 'visit'], [15, 'pond'], [18, 'pantemannen'], [21, 'surgeon'], [24, 'pantemannen'], [27, 'surgeon'], [30, 'both']])
  })

  it('make every rematch longer than the fight before it', () => {
    for (const kind of ['pantemannen', 'surgeon', 'both', 'pond']) {
      const rounds = nights.map(nightOn).filter((night) => night.kind === kind).map(({ extraRounds }) => extraRounds)
      expect(rounds).toEqual([...new Set(rounds)].sort((a, b) => a - b))
    }
  })

  it('claim five nights, then nine, then nothing', () => {
    expect(nights.map(lastKnownNight)).toEqual(nights.map((night) => (night <= 5 ? 5 : night <= 9 ? 9 : null)))
  })
})

describe('the bottle nights after the false endings', () => {
  it('never feel like the night before', () => {
    for (const night of LATE.slice(1)) {
      const [now, before] = [nightOn(night), nightOn(LATE[LATE.indexOf(night) - 1])]
      const changed = now.dangers.filter((danger) => !before.dangers.includes(danger)).length + before.dangers.filter((danger) => !now.dangers.includes(danger)).length
      expect(changed, `dangers of night ${night}`).toBeGreaterThanOrEqual(3)
      for (const part of ['rules', 'forms', 'errands'] as const) expect(now[part], `${part} of night ${night}`).not.toEqual(before[part])
    }
  })

  it('get slowly harder and then level off', () => {
    const dangers = LATE.map((night) => nightOn(night).dangers.length + nightOn(night).forms.length)
    const means = [dangers.slice(0, 6), dangers.slice(6, 12), dangers.slice(12)].map((part) => part.reduce((sum, each) => sum + each, 0) / part.length)
    expect(means[1]).toBeGreaterThan(means[0])
    expect(means[2]).toBeGreaterThanOrEqual(means[1])
    expect(means[2] - means[1]).toBeLessThan(means[1] - means[0])
  })

  it('leave the speed where it was on the seventh', () => {
    for (const size of teamSizes) {
      for (const night of LATE) {
        expect(getRules(night, size).run).toBeLessThanOrEqual(getRules(7, size).run)
        expect(getRules(night, size).arrival).toBeGreaterThanOrEqual(40)
      }
    }
  })
})

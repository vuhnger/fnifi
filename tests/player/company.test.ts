import { describe, expect, it } from 'vitest'
import { BLEED_SECONDS, REVIVE_SECONDS, TOGETHER, WAKE_SECONDS } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { standAt } from '../../shared/objectives/sites.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import { runUntil } from '../support/run.ts'
import { createTeam } from '../support/team.ts'
import { LOBBY } from '../support/places.ts'

const beside = (metres: number) => ({ ...LOBBY, x: LOBBY.x + metres })

function fall(size: number, night = 1) {
  const { sim } = createTeam(size, 1, night)
  sim.monster.arrive = () => undefined
  sim.surgeon.scheduleReturn(Infinity)
  const [player, friend, other] = sim.standing()
  player.body = { ...LOBBY }
  friend.body = beside(1)
  sim.capture(player)
  return { sim, player, friend, other }
}

function secondsToRevive(sim: Simulation) {
  sim.act('p1', { type: 'hold', kind: 'revive', player: 'p0' })
  return runUntil(sim, 20, () => sim.players.get('p0')!.status === 'active')
}

describe('two who stay close', () => {
  it.each([
    ['nobody else', 2, 0, false],
    ['somebody beside', 3, TOGETHER.reach - 1.2, true],
    ['somebody across the hall', 3, TOGETHER.reach + 2, false],
  ] as const)('help a teammate up with %s', (_, size, metres, isShared) => {
    const { sim, other } = fall(size)
    if (other) other.body = beside(metres)
    expect(secondsToRevive(sim)).toBeCloseTo(REVIVE_SECONDS / (isShared ? TOGETHER.haste : 1), 0)
  })

  it.each(['hidden', 'downed', 'dead', 'left', 'away', 'waiting'] as const)('are not two when the other is %s', (status) => {
    const { sim, friend, other } = fall(3)
    Object.assign(other, { body: beside(1.5), status })
    expect(sim.haste(friend)).toBe(1)
  })

  it('are not two on different floors', () => {
    const { sim, friend, other } = fall(3)
    other.body = { ...beside(1), floor: 1 }
    expect(sim.haste(friend)).toBe(1)
  })

  it('finish an objective sooner, and are shown how fast', () => {
    const secondsToHold = (isShared: boolean) => {
      const { sim } = createTeam(2, 1, 4)
      sim.monster.arrive = () => undefined
      sim.objectives.plan = []
      sim.objectives.launch('switches')
      const [site] = sim.objectives.current!.sites
      const [player, friend] = sim.standing()
      player.body = standAt(site)
      friend.body = isShared ? standAt(site) : { ...LOBBY }
      sim.act(player.id, { type: 'hold', kind: 'objective', site: site.id })
      const { hold } = sim.snapshot(player.id).players[0]
      expect(hold).toMatchObject({ isShared, pace: expect.closeTo((isShared ? TOGETHER.haste : 1) / site.seconds) })
      return runUntil(sim, 60, () => site.charge >= 1)
    }
    expect(secondsToHold(true) * TOGETHER.haste).toBeCloseTo(secondsToHold(false), 0)
  })
})

describe('somebody who bled out', () => {
  const die = (night?: number) => {
    const fallen = fall(2, night)
    runUntil(fallen.sim, BLEED_SECONDS + 1, () => fallen.player.status === 'dead')
    fallen.friend.body = beside(1)
    return fallen
  }

  it('gets up where they fell when a teammate comes, and waits while it happens', () => {
    const { sim, player } = die()
    expect(secondsToRevive(sim)).toBeCloseTo(WAKE_SECONDS, 0)
    expect(player).toMatchObject({ status: 'active', body: LOBBY, bag: [] })
    expect(WAKE_SECONDS).toBeGreaterThan(REVIVE_SECONDS)
  })

  it('stays where they are on a night nobody wakes up', () => {
    const { sim, player, friend } = die(SURGEON_NIGHT)
    sim.act(friend.id, { type: 'hold', kind: 'revive', player: player.id })
    expect(friend.hold).toBeNull()
  })
})

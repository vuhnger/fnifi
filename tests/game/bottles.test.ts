import { describe, expect, it } from 'vitest'
import { FIGHT_NIGHT, isBottle, itemSpots } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { VIEW_CONE, isFacing } from '../../shared/oddities/oddityBehaviours.ts'
import { tick, unlockEntrance } from '../support/bot.ts'
import { bottleNights } from '../support/nights.ts'
import { teamOf, teamSizes } from '../support/team.ts'

const bottlesIn = (sim: Simulation) => sim.supplies.items.filter(({ kind }) => isBottle(kind))

describe('the bottles of a night', () => {
  it.each(bottleNights.flatMap((night) => teamSizes.map((size) => ({ night, size }))))('come with him on night $night with $size players', ({ night, size }) => {
    const { sim } = teamOf(size, 3, night)
    sim.elapsed = sim.rules.arrival - 0.5
    tick(sim, 0.4)
    expect(sim.monster.state).toBe('absent')
    expect(bottlesIn(sim)).toEqual([])
    const { revision } = sim.worldState()
    tick(sim, 0.4)
    expect(sim.monster.state).not.toBe('absent')
    expect(bottlesIn(sim).length).toBeGreaterThanOrEqual(sim.quota)
    expect(sim.worldState().revision).toBeGreaterThan(revision)
  })

  it('never appear where somebody is looking or on top of something else', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { sim } = teamOf(3, seed, 1)
      const others = [...sim.supplies.items]
      sim.standing().forEach((player, index) => {
        const { floor, x, z } = itemSpots[(seed * 31 + index * 57) % itemSpots.length]
        Object.assign(player, { body: { floor, x, z }, yaw: seed + index })
      })
      sim.layBottles()
      const watchers = sim.standing().map(({ id, body, yaw }) => ({ ...body, id, yaw, light: true }))
      for (const bottle of bottlesIn(sim)) {
        expect(watchers.some((watcher) => isFacing(sim.world, watcher, bottle, Infinity, VIEW_CONE))).toBe(false)
        expect(others.some(({ floor, x, y, z }) => floor === bottle.floor && x === bottle.x && y === bottle.y && z === bottle.z)).toBe(false)
      }
    }
  })

  it('do not come early when cava is thrown', () => {
    const { sim } = teamOf(1, 1, 3)
    const [player] = sim.standing()
    player.bag = ['cava']
    sim.act(player.id, { type: 'cava', yaw: 0 })
    tick(sim, 3)
    expect(player.bag).toEqual([])
    expect(bottlesIn(sim)).toEqual([])
  })

  it('are gone again when the night is played once more', () => {
    const { sim } = teamOf(1, 1, 1)
    sim.layBottles()
    sim.startNight(1)
    expect(bottlesIn(sim)).toEqual([])
  })

  it('are there at once when the fight is played once more', () => {
    const { sim } = teamOf(1, 1, FIGHT_NIGHT)
    sim.layBottles()
    unlockEntrance(sim)
    sim.mercy = true
    const [player] = sim.standing()
    sim.capture(player)
    expect(sim.phase).toBe('lost')
    sim.proceed(player.id)
    expect(sim.finale).not.toBeNull()
    expect(bottlesIn(sim).length).toBeGreaterThanOrEqual(sim.quota)
  })
})

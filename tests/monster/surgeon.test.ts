import { describe, expect, it } from 'vitest'
import { FLOOR_HEIGHT } from '../../shared/map/building.ts'
import { DISARM_BOTTLES, MAX_PLAYERS, RETURN, SURGEON, weaponCount, weaponRules, GLIMPSE_AT } from '../../shared/game/rules.ts'
import { findFirstNight, findNights, SURGEON_NIGHT } from '../support/nights.ts'
import type { GameEvent, SurgeonState, SurgeonWeapon } from '../../shared/game/state.ts'
import { type Body, gap } from '../../shared/map/world.ts'
import { tick } from '../support/bot.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { LOBBY } from '../support/places.ts'


function meeting(state: SurgeonState, size = 2, distance = 4, night = SURGEON_NIGHT) {
  const { sim } = createTeam(size, 1, night)
  sim.standing().forEach((player, index) => (player.body = { ...LOBBY, x: LOBBY.x + index * 0.7, z: LOBBY.z + distance }))
  const [player] = sim.standing()
  Object.assign(sim.surgeon, { body: { ...LOBBY }, yaw: 0, state, target: player.id, switchIn: 60 })
  return { sim, surgeon: sim.surgeon, player }
}

function listBlows(seed: number) {
  const { sim, team } = createTeam(3, seed, SURGEON_NIGHT)
  const acts: { act: string; weapon: SurgeonWeapon; time: number }[] = []
  while (sim.phase === 'playing' && sim.time < 200) {
    team.play(0.1)
    for (const event of team.events.splice(0)) if (event.type === 'surgeon') acts.push({ ...event, time: sim.time })
  }
  return acts.flatMap(({ act, weapon, time }, index) => {
    const before = acts[index - 1]
    return act === 'hit' || act === 'miss' ? [{ weapon, warning: before?.act === 'wind-up' ? time - before.time : 0 }] : []
  })
}

const isSurgeon = (event: GameEvent) => event.type === 'surgeon'

describe('the Surgeon', () => {
  it('winds up before every blow, long enough to read', { timeout: 60_000 }, () => {
    const blows = [1, 2, 3].flatMap(listBlows)
    expect(blows.length).toBeGreaterThan(5)
    for (const { warning, weapon } of blows) expect(warning).toBeGreaterThan(weaponRules[weapon].windUp - 0.15)
  })

  it('misses a player who steps out of reach during the wind-up', () => {
    const { sim, surgeon, player } = meeting('hunt', 1, 1.2)
    while (surgeon.state !== 'attack') sim.update(0.05)
    sim.drain()
    player.body = { ...LOBBY, z: LOBBY.z + 9 }
    tick(sim, weaponRules[surgeon.weapon].windUp + 0.1)
    expect(sim.drain().filter(isSurgeon)).toMatchObject([{ act: 'miss' }])
    expect(player.status).toBe('active')
  })

  it('loses a weapon only to a bottle that lands while it commits', () => {
    for (const { state, lost } of [{ state: 'charge', lost: 1 }, { state: 'attack', lost: 1 }, { state: 'hunt', lost: 0 }, { state: 'stalk', lost: 0 }] as const) {
      const { surgeon, player } = meeting(state)
      const before = surgeon.armament
      expect(surgeon.strikeBack(player.id, 'bottle')).toBe(true)
      expect(before - surgeon.armament, state).toBe(lost)
      expect(surgeon.state).toBe('stunned')
    }
  })

  it.each(['charge', 'attack', 'hunt', 'stalk'] as const)('is gone at once when a bottle hits during a %s, and comes back out of sight', (state) => {
    for (const kind of ['bottle', 'cava'] as const) {
      const { sim, surgeon, player } = meeting(state, 1)
      surgeon.strikeBack(player.id, kind)
      const until = (isDone: () => boolean) => {
        let time = 0
        for (; time < 30 && !isDone(); time += 0.05) sim.update(0.05)
        return time
      }
      expect(until(() => surgeon.state === 'absent'), kind).toBeLessThan(SURGEON.flinchSeconds + SURGEON.dashSeconds + 0.2)
      expect(player.status).toBe('active')
      const left: Body = surgeon.body
      const [least, most] = SURGEON.struckSeconds.alone[kind]
      const away = until(() => surgeon.state !== 'absent')
      expect(away).toBeGreaterThan(least - 0.1)
      expect(away).toBeLessThan(most + 2)
      expect(gap(surgeon.body, left)).toBeGreaterThan(RETURN.apart)
      expect(gap(surgeon.body, player.body)).toBeGreaterThan(RETURN.range.nearest)
      expect(surgeon.isUnseenAt(surgeon.body, [player])).toBe(true)
    }
  })

  it.each([...findNights('surgeon'), ...findNights('both')])('is gone at once on night %i', (night) => {
    const { sim, surgeon, player } = meeting('hunt', 1, 4, night)
    surgeon.strikeBack(player.id, 'bottle')
    tick(sim, SURGEON.flinchSeconds + SURGEON.dashSeconds + 0.2)
    expect(surgeon.state).toBe('absent')
  })

  it('carries more weapons against a bigger team, and never more than there are bottles', () => {
    expect(teamSizes.map(weaponCount)).toEqual([3, 4, 4, 5, 5, 6, 6])
    expect(weaponCount(MAX_PLAYERS)).toBeLessThan(DISARM_BOTTLES)
  })

  it('goes after everyone, changes weapon, sets traps, vanishes and comes back', { timeout: 30_000 }, () => {
    const { sim, team } = createTeam(4, 2, SURGEON_NIGHT)
    const seen = { targets: new Set<string>(), weapons: new Set<string>(), states: new Set<string>() }
    team.play(600, () => {
      const view = sim.surgeon.view()
      if (!view) return false
      if (view.target) seen.targets.add(view.target)
      seen.weapons.add(view.weapon)
      seen.states.add(view.state)
      return false
    })
    expect(seen.targets.size).toBe(4)
    expect(seen.weapons.size).toBe(3)
    for (const state of ['stalk', 'hunt', 'charge', 'attack', 'vanish', 'set-trap']) expect(seen.states).toContain(state)
    expect(team.events.filter((event) => event.type === 'surgeon' && event.act === 'vanish').length).toBeGreaterThan(1)
    expect(team.events.some((event) => event.type === 'trap' && event.act === 'laid')).toBe(true)
  })

  it('stuns itself on a wall when a charge misses', () => {
    const { sim, surgeon, player } = meeting('charge', 1, 8)
    Object.assign(surgeon, { body: { ...LOBBY }, yaw: Math.PI })
    Object.assign(player, { status: 'downed', bleed: 60 })
    surgeon.update(0)
    let elapsed = 0
    while (surgeon.state === 'charge' && elapsed < SURGEON.chargeWarning + SURGEON.chargeSeconds + 1) {
      surgeon.update(0.05)
      elapsed += 0.05
    }
    expect(sim.drain().filter(isSurgeon)).toContainEqual(expect.objectContaining({ act: 'crash' }))
    expect(surgeon.state).toBe('stunned')
  })

  it('only watches from afar on the nights before, and never strikes', () => {
    for (const { night, isSeen } of [{ night: findFirstNight('glimpse') - 1, isSeen: false }, { night: findFirstNight('glimpse'), isSeen: true }]) {
      const { sim } = createTeam(1, 3, night)
      const [player] = sim.standing()
      const states = new Set<string>()
      let nearest = Infinity
      while (sim.phase === 'playing' && sim.elapsed < GLIMPSE_AT + 30) {
        Object.assign(player, { status: 'active', bleed: 0 })
        sim.monster.state = 'absent'
        sim.update(0.1)
        const view = sim.surgeon.view()
        if (!view) continue
        states.add(view.state)
        nearest = Math.min(nearest, Math.hypot(view.x - player.body.x, (view.floor - player.body.floor) * FLOOR_HEIGHT, view.z - player.body.z))
      }
      expect([...states]).toEqual(isSeen ? ['stalk'] : [])
      expect(nearest).toBeGreaterThan(SURGEON.glimpseNearest)
    }
  })

  it('shows himself on the floor of the player', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { sim } = createTeam(1, seed, 3 + (seed % 3))
      sim.surgeon.glimpse()
      expect([undefined, sim.standing()[0]!.body.floor]).toContain(sim.surgeon.view()?.floor)
    }
  })
})

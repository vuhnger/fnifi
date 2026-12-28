import { describe, expect, it } from 'vitest'
import { EXIT, MACHINE, START } from '../../shared/map/building.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { TRAP } from '../../shared/game/rules.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import type { TrapKind } from '../../shared/game/state.ts'
import { walkPath, tick } from '../support/bot.ts'
import { createTeam } from '../support/team.ts'

const spot = { floor: 0, x: 92, z: 10 }

function trapped(kind: TrapKind, size = 2) {
  const { sim } = createTeam(size, 1, SURGEON_NIGHT)
  sim.surgeon.scheduleReturn(Infinity)
  const [player, mate] = sim.standing()
  for (const { body } of sim.players.values()) Object.assign(body, { floor: 0, x: 92, z: 16 })
  sim.traps.lay(spot, 0, kind)
  const trap = () => sim.snapshot().traps[0]
  return { sim, player, mate, trap }
}

describe('traps', () => {
  it('holds whoever steps in a snare until they have struggled loose', () => {
    const { sim, player, trap } = trapped('snare', 1)
    player.body = { ...spot }
    tick(sim, 0.2)
    expect(trap()).toMatchObject({ state: 'sprung', held: player.id })
    expect(sim.snapshot().players[0].held).toBe(true)
    expect(walkPath(sim, player.id, { floor: 0, x: 92, z: 14 }, 3, 2)).toBe(false)
    sim.act(player.id, { type: 'hold', kind: 'trap', trap: trap().id })
    tick(sim, TRAP.struggleSeconds - 0.5)
    expect(player.held).toBe(true)
    tick(sim, 1)
    expect(player.held).toBe(false)
    expect(trap()).toMatchObject({ state: 'spent', held: null })
  })

  it('lets a teammate free a captive faster than the captive can', () => {
    const { sim, player, mate, trap } = trapped('snare')
    player.body = { ...spot }
    tick(sim, 0.2)
    mate.body = { ...spot, z: spot.z + 1 }
    sim.act(mate.id, { type: 'hold', kind: 'trap', trap: trap().id })
    tick(sim, TRAP.freeSeconds + 0.2)
    expect(player.held).toBe(false)
    expect(TRAP.freeSeconds).toBeLessThan(TRAP.struggleSeconds)
  })

  it('can be disarmed from beside it but not from across the room', () => {
    const { sim, player, trap } = trapped('gas')
    sim.act(player.id, { type: 'hold', kind: 'trap', trap: trap().id })
    expect(player.hold).toBeNull()
    player.body = { ...spot, z: spot.z + 1 }
    sim.act(player.id, { type: 'hold', kind: 'trap', trap: trap().id })
    tick(sim, TRAP.disarmSeconds + 0.2)
    expect(trap().state).toBe('spent')
    player.body = { ...spot }
    tick(sim, 0.2)
    expect(player.drugged).toBe(0)
  })

  it('cuts a walker with a wire, but not one who jumps it', () => {
    for (const { height, isCut } of [{ height: 0, isCut: true }, { height: TRAP.wireHeight + 0.1, isCut: false }]) {
      const { sim, player, trap } = trapped('wire')
      Object.assign(player, { body: { ...spot, x: spot.x + 0.8 }, height })
      sim.traps.update(0.05)
      expect(player.wounded > 0).toBe(isCut)
      expect(trap().state).toBe(isCut ? 'sprung' : 'armed')
    }
  })

  it('drugs everyone near a gas trap and then runs dry', () => {
    const { sim, player, mate, trap } = trapped('gas')
    player.body = { ...spot }
    mate.body = { ...spot, z: spot.z + TRAP.gasRadius - 0.3 }
    tick(sim, 0.2)
    expect([player.drugged > 0, mate.drugged > 0]).toEqual([true, true])
    for (const { body } of [player, mate]) body.z = 16
    tick(sim, TRAP.gasSeconds + 0.2)
    expect(trap().state).toBe('spent')
  })

  it('is laid where the players have walked, out of their sight and clear of the start, the exit and the machine', () => {
    const { sim } = createTeam(1, 2, SURGEON_NIGHT)
    sim.surgeon.scheduleReturn(Infinity)
    const [player] = sim.standing()
    expect(sim.traps.busiestSpot()).toBeNull()
    const visited: { floor: number; x: number; z: number }[] = []
    for (const target of [MACHINE, { floor: 0, x: 70, z: 15 }, MACHINE]) {
      walkPath(sim, player.id, target, 3, 60)
      visited.push({ ...player.body })
    }
    const found = sim.traps.busiestSpot()
    expect(found).not.toBeNull()
    const { floor, x, z } = found!.body
    expect(floor).toBe(0)
    for (const place of [player.body, START, EXIT, MACHINE]) if (place.floor === floor) expect(Math.hypot(place.x - x, place.z - z)).toBeGreaterThan(TRAP.sparedRadius)
  })

  it('never has more traps standing than the limit', () => {
    const { sim } = trapped('snare')
    for (let index = 0; index < TRAP.limit * 2; index++) sim.traps.lay(spot, 0, 'wire')
    expect(sim.snapshot().traps).toHaveLength(TRAP.limit)
  })

  it('accepts a hold on a trap from the wire only with a sound id', () => {
    const hold = (trap: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'hold', kind: 'trap', trap } }))
    expect(hold(3)).not.toBeNull()
    expect(hold('3')).toBeNull()
    expect(hold(-1)).toBeNull()
  })
})

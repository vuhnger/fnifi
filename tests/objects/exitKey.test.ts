import { describe, expect, it } from 'vitest'
import { EXIT, START } from '../../shared/map/building.ts'
import { findPath } from '../../shared/map/nav.ts'
import { BAG_SIZE, type ItemKind, hasRoom } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import { remoteDumpsters } from '../../shared/objects/dumpsters.ts'
import { TUB_KEY } from '../../shared/objects/exitKey.ts'
import { bottleNights, FIGHT_NIGHT } from '../support/nights.ts'
import { unlockEntrance } from '../support/bot.ts'
import { createTeam } from '../support/team.ts'

const FIRST_LOCKED = 3
const LATE_NIGHT = 7

function afterQuota(night: number, size = 1) {
  const { sim } = createTeam(size, 1, night)
  sim.objectives.plan = []
  sim.credit(sim.quota)
  return { sim, players: sim.standing() }
}

const loose = (sim: Simulation) => sim.supplies.items.filter(({ kind }) => kind === 'key')

function take(sim: Simulation, player: Player) {
  const [key] = loose(sim)
  player.body = { floor: key!.floor, x: key!.x, z: key!.z }
  sim.act(player.id, { type: 'item', id: key!.id })
}

function useExit(sim: Simulation, player: Player) {
  player.body = { ...EXIT }
  sim.act(player.id, { type: 'exit' })
}

describe('the key to the main entrance', () => {
  it.each(bottleNights)('is needed on night %i only when it is late enough', (night) => {
    const { sim } = afterQuota(night)
    const isNeeded = night >= FIRST_LOCKED
    expect(loose(sim)).toHaveLength(isNeeded ? 1 : 0)
    expect(sim.exitOpen).toBe(!isNeeded)
    expect(sim.finale).toBeNull()
  })

  it('floats in the hot tub, within reach from beside it, once the last bottle is in', () => {
    const { sim } = createTeam(1, 1, LATE_NIGHT)
    expect(loose(sim)).toEqual([])
    sim.credit(sim.quota)
    expect(loose(sim)).toMatchObject([TUB_KEY])
    const [player] = sim.standing()
    const beside = findPath(START, TUB_KEY)!.at(-1)!
    player!.body = { floor: beside.floor, x: beside.x, z: beside.z }
    sim.act(player!.id, { type: 'item', id: loose(sim)[0]!.id })
    expect(player!.bag).toEqual(['key'])
  })

  it.each([FIRST_LOCKED, 4])('lies on a dumpster under Escape on night %i, never on the one with the sack', (night) => {
    for (let seed = 1; seed < 12; seed++) {
      const { sim } = createTeam(1, seed, night)
      sim.layBottles()
      sim.credit(sim.quota)
      const [key] = loose(sim)
      const isAt = (spot: { x: number; z: number }) => Math.hypot(spot.x - key!.x, spot.z - key!.z) < 0.01
      expect(remoteDumpsters.some(isAt)).toBe(true)
      expect(sim.supplies.items.filter(({ kind }) => kind === 'sack').some(isAt)).toBe(false)
      expect(findPath(START, key!, { doorPenalty: (door) => (sim.world.doorLocked[door] ? Infinity : 0) })!.at(-1)!.floor).toBe(key!.floor)
    }
  })

  it('comes with a second chance for whoever fetches it alone', () => {
    const { sim } = createTeam(1, 1, LATE_NIGHT)
    sim.mercy = true
    sim.credit(sim.quota)
    expect(sim.mercy).toBe(false)
  })

  it('fits in a full bag, and leaves room for as many bottles', () => {
    const full: ItemKind[] = Array(BAG_SIZE).fill('can')
    expect(hasRoom(full, 'key')).toBe(true)
    expect(hasRoom(['key', ...full.slice(1)], 'can')).toBe(true)
    expect(hasRoom(['key', ...full], 'can')).toBe(false)
  })

  it('opens the way home for everybody', () => {
    const { sim, players: [ada, bo] } = afterQuota(LATE_NIGHT, 2)
    useExit(sim, bo!)
    expect(bo!.status).toBe('active')
    take(sim, ada!)
    useExit(sim, bo!)
    expect(bo!.status).toBe('active')
    useExit(sim, ada!)
    expect(sim.drain()).toContainEqual({ type: 'key', player: ada!.id })
    expect(ada).toMatchObject({ status: 'active', bag: [] })
    useExit(sim, bo!)
    useExit(sim, ada!)
    expect(sim.phase).toBe('won')
  })

  it.each([1, 2])('is dropped where its carrier is caught, in a team of %i', (size) => {
    const { sim, players: [ada] } = afterQuota(LATE_NIGHT, size)
    take(sim, ada!)
    ada!.body = { ...START }
    sim.capture(ada!)
    const [key] = loose(sim)
    expect(ada!.bag).toEqual([])
    expect(key!.floor).toBe(START.floor)
    expect(Math.hypot(key!.x - START.x, key!.z - START.z)).toBeLessThan(1)
  })

  it('stays behind when its carrier disconnects for good', () => {
    const { sim, players: [ada] } = afterQuota(LATE_NIGHT, 2)
    take(sim, ada!)
    sim.removePlayer(ada!.id)
    expect(loose(sim)).toHaveLength(1)
  })

  it('calls Pantemannen on the night of the fight, and is not needed again in a rematch', () => {
    const { sim } = createTeam(1, 1, FIGHT_NIGHT)
    unlockEntrance(sim)
    expect(sim.finale).not.toBeNull()
    expect(sim.exitOpen).toBe(false)
    sim.mercy = true
    const [player] = sim.standing()
    sim.capture(player!)
    sim.proceed(player!.id)
    expect(sim.finale).not.toBeNull()
    expect(loose(sim)).toEqual([])
  })

  it('has to be fetched again when the night starts over', () => {
    const { sim } = createTeam(1, 1, LATE_NIGHT)
    unlockEntrance(sim)
    expect(sim.exitOpen).toBe(true)
    sim.startNight(LATE_NIGHT)
    sim.credit(sim.quota)
    expect(sim.exitOpen).toBe(false)
  })

  it.each([1, 2, 3])('can be fetched from under Escape and brought home by a team of %i', (size) => {
    const { sim, team } = createTeam(size, 1, FIRST_LOCKED)
    sim.credit(sim.quota)
    team.play(300)
    expect(sim.phase).toBe('won')
  })
})

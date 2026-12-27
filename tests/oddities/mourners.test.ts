import { describe, expect, it } from 'vitest'
import { roomAt } from '../../shared/map/building.ts'
import { bearing, distance } from '../../shared/common/math.ts'
import { Mourners, WEEPING_SPOT } from '../../shared/oddities/mourners.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import type { OddityPlayer } from '../../shared/oddities/oddity.ts'
import { nightOn } from '../../shared/game/nights.ts'
import { MOURNERS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { World } from '../../shared/map/world.ts'
import { bottleNights } from '../support/nights.ts'

const STEP = 1 / 30
const seeds = [1, 2, 3, 4, 5, 6]
const playerAt = (x: number, z: number, yaw: number, id = 'a'): OddityPlayer => ({ id, floor: -1, x, z, yaw, light: true })
const away = (mourner: { x: number; z: number }, x: number, z: number, id = 'a') => playerAt(x, z, bearing({ x, z }, mourner) + Math.PI, id)

function run(mourners: Mourners, seconds: number, players: OddityPlayer[]) {
  for (let time = 0; time < seconds; time += STEP) mourners.update(STEP, players, players)
}

describe('the mourners', () => {
  it('start in the archive on walkable floor, as many as the night asks for', () => {
    for (const seed of seeds) {
      for (const night of bottleNights) {
        const views = new Mourners(seed, night, new World()).view()
        expect(views).toHaveLength(nightOn(night).mourners)
        for (const view of views) {
          expect(roomAt(view.floor, view.x, view.z)?.id).toBe('archive')
          expect(isWalkable(view)).toBe(true)
        }
      }
    }
  })

  it('stand perfectly still while somebody has them in view', () => {
    const mourners = new Mourners(1, 1, new World())
    const [before] = mourners.view()
    run(mourners, 20, [playerAt(WEEPING_SPOT.x - 6, WEEPING_SPOT.z, Math.PI / 2)])
    expect(mourners.view()[0]).toEqual(before)
  })

  it('stand still for a second player while the first one looks away', () => {
    const mourners = new Mourners(1, 1, new World())
    const [before] = mourners.view()
    run(mourners, 20, [playerAt(WEEPING_SPOT.x - 5, WEEPING_SPOT.z, -Math.PI / 2), playerAt(WEEPING_SPOT.x - 9, WEEPING_SPOT.z, Math.PI / 2, 'b')])
    expect(mourners.view()[0]).toEqual(before)
  })

  it('come closer with their hands lowered once nobody looks, and reach the player', () => {
    const mourners = new Mourners(1, 1, new World())
    const player = away(WEEPING_SPOT, WEEPING_SPOT.x - 6, WEEPING_SPOT.z)
    run(mourners, 1, [player])
    const [halfway] = mourners.view()
    expect(distance(halfway, player)).toBeLessThan(5)
    expect(mourners.drain()).toEqual([])
    run(mourners, 5, [player])
    const [arrived] = mourners.view()
    expect(arrived.reveal).toBeGreaterThan(halfway.reveal)
    expect(mourners.drain()).toEqual([expect.objectContaining({ type: 'mourner', player: 'a' })])
  })

  it('rest after a touch', () => {
    const mourners = new Mourners(1, 1, new World())
    const player = away(WEEPING_SPOT, WEEPING_SPOT.x - 3, WEEPING_SPOT.z)
    run(mourners, 5, [player])
    mourners.drain()
    const [before] = mourners.view()
    run(mourners, MOURNERS.restSeconds - 8, [player])
    expect(mourners.view()[0]).toEqual(before)
  })

  it('never leave the archive, and ignore whoever is outside it', () => {
    for (const seed of seeds) {
      const mourners = new Mourners(seed, bottleNights.at(-1)!, new World())
      const before = mourners.view()
      run(mourners, 5, [playerAt(43, 4.5, Math.PI)])
      expect(mourners.view()).toEqual(before)
      run(mourners, 40, [playerAt(43, 6.2, Math.PI)])
      for (const view of mourners.view()) expect(roomAt(view.floor, view.x, view.z)?.id).toBe('archive')
    }
  })

  it('do the same thing for the same seed', () => {
    const [first, second] = [0, 1].map(() => {
      const mourners = new Mourners(5, 4, new World())
      run(mourners, 12, [playerAt(43, 11.4, -Math.PI / 2), playerAt(70, 6.3, Math.PI, 'b')])
      return mourners.view()
    })
    expect(first).toEqual(second)
  })

  it('put out the torch for a while without hurting anyone', () => {
    const simulation = new Simulation(1)
    simulation.addPlayer('a', 'A')
    simulation.startNight(3)
    const player = simulation.players.get('a')!
    Object.assign(player, { body: { floor: -1, x: WEEPING_SPOT.x - 0.8, z: WEEPING_SPOT.z }, yaw: -Math.PI / 2 })
    expect(simulation.snapshot().players[0].light).toBe(true)
    simulation.update(STEP)
    expect(simulation.drain().map(({ type }) => type)).toContain('mourner')
    expect(simulation.snapshot().players[0]).toMatchObject({ light: false, status: 'active' })
    for (let time = 0; time < MOURNERS.torchSeconds + 0.1; time += STEP) simulation.update(STEP)
    expect(simulation.snapshot().players[0]).toMatchObject({ light: true, status: 'active' })
  })
})

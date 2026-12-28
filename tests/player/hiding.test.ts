import { describe, expect, it } from 'vitest'
import { EXIT, isSolid, roomAt } from '../../shared/map/building.ts'
import { type Locker, lockers } from '../../shared/map/furniture/furniture.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { createRegion } from '../../shared/map/nav.ts'
import { canHide, getStepOut } from '../../shared/player/hiding.ts'
import { createTeam } from '../support/team.ts'

const STEP = 0.2
const offsets = Array.from({ length: 25 }, (_, index) => (index - 12) * STEP)
const around = ({ floor, x, z }: Locker) => offsets.flatMap((dx) => offsets.map((dz) => ({ floor, x: x + dx, z: z + dz }))).filter(isWalkable)

describe('hiding places', () => {
  it('never stand inside a closed shaft', () => {
    expect(lockers.filter(({ floor, x, z }) => isSolid(roomAt(floor, x, z)!))).toEqual([])
  })

  it('let you in from where you step out again', () => {
    const { sim } = createTeam(1, 1, 6)
    expect(lockers.filter((locker) => !canHide(sim.world, getStepOut(locker), locker))).toEqual([])
  })

  it.each([1, 2, 3, 4, 5, 6])('never lead through a wall into a closed room on night %i', (night) => {
    const { sim } = createTeam(1, night, night)
    const isReached = createRegion(EXIT, { doorPenalty: (door) => (sim.world.doorLocked[door] ? Infinity : 0) })
    const closed = lockers.filter((locker) => !isReached(getStepOut(locker)))
    const ways = closed.flatMap((locker) => around(locker).filter((body) => isReached(body) && canHide(sim.world, body, locker)))
    expect(ways).toEqual([])
  })

  it('keep a player outside a wall where they are', () => {
    const { sim } = createTeam(1, 1, 1)
    const [player] = sim.standing()
    const locker = lockers.find(({ floor, x, z }) => roomAt(floor, x, z)?.id === 'prolog')!
    const outside = around(locker).find((body) => Math.hypot(body.x - locker.x, body.z - locker.z) < 2 && roomAt(body.floor, body.x, body.z)?.id === 'cross')!
    player.body = { ...outside }
    sim.act(player.id, { type: 'locker', id: locker.id })
    expect(player.status).toBe('active')
    expect(player.body).toEqual(outside)
  })
})

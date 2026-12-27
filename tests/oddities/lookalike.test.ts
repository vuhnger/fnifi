import { describe, expect, it } from 'vitest'
import { doors } from '../../shared/map/building.ts'
import { Lookalike, corners } from '../../shared/oddities/lookalike.ts'
import { bearing, distance } from '../../shared/common/math.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { LOOKALIKE, NIGHT_SECONDS } from '../../shared/game/rules.ts'
import { firstWith, SURGEON_NIGHT } from '../support/nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { MonsterState } from '../../shared/game/state.ts'
import { cuesFor } from '../../src/game/cues/cues.ts'
import { messageFor } from '../../src/ui/hud/messages.ts'
import type { Body } from '../../shared/map/world.ts'
import { LOBBY } from '../support/places.ts'

const STEP = 0.1
const faraway = { floor: 1, x: 92, z: 8 }

type Scene = { night?: number; mate?: Body | null; state?: MonsterState; seed?: number }

function gather({ night = firstWith('lookalike'), mate = faraway, state = 'patrol', seed = 5 }: Scene = {}) {
  const sim = new Simulation(3)
  const ada = sim.addPlayer('a', 'Ada')!
  const bo = mate && sim.addPlayer('b', 'Bo')!
  sim.startNight(night)
  sim.monster.state = state
  ada.body = { ...LOBBY }
  if (bo) bo.body = { ...mate }
  sim.drain()
  const lookalike = new Lookalike(sim, seed)
  const step = (seconds: number, until: () => boolean = () => false) => {
    for (let time = 0; time < seconds && !until(); time += STEP) {
      lookalike.update(STEP, sim.standing().map(({ id, body, yaw, light }) => ({ ...body, id, yaw, light })))
    }
    return lookalike.view()
  }
  const appear = () => {
    const view = step(NIGHT_SECONDS, () => lookalike.view() !== null)!
    const copied = sim.players.get(view.player)!
    return { view, copied, finder: copied === ada ? bo! : ada }
  }
  const look = (player: Player, metres?: number) => {
    const view = lookalike.view()!
    if (metres !== undefined) {
      const share = metres / distance(player.body, view)
      player.body = { floor: view.floor, x: view.x + (player.body.x - view.x) * share, z: view.z + (player.body.z - view.z) * share }
    }
    player.yaw = bearing(player.body, view)
  }
  const heard = () => sim.drain().filter(({ type }) => type === 'lookalike').length
  return { sim, bo: bo as Player, lookalike, step, appear, look, heard }
}

describe('a teammate who is not there', () => {
  it('wears somebody who is far away and stands behind the back of the one who finds it', () => {
    const { sim, appear } = gather()
    const { view, finder, copied } = appear()
    expect(view).toMatchObject({ watching: null, floor: finder.body.floor })
    expect(copied.body.floor).not.toBe(view.floor)
    expect(distance(finder.body, view)).toBeGreaterThanOrEqual(LOOKALIKE.range.nearest)
    expect(distance(finder.body, view)).toBeLessThan(LOOKALIKE.range.farthest)
    expect(sim.world.clear(view.floor, finder.body, view, 1.5)).toBe(true)
  })

  it('only stands in corners that are clear of every door', () => {
    expect(corners.length).toBeGreaterThan(100)
    for (const corner of corners) {
      expect(isWalkable(corner)).toBe(true)
      expect(doors.some((door) => door.floor === corner.floor && distance(door, corner) < 2)).toBe(false)
    }
  })

  it.each<[string, Scene]>([
    ['on the first nights', { night: firstWith('lookalike') - 1 }],
    ['alone', { mate: null }],
    ['beside the real one', { mate: { ...LOBBY, x: LOBBY.x + 3 } }],
    ['during a hunt', { state: 'chase' }],
    ['during a search', { state: 'search' }],
    ['on the night of the Surgeon', { night: SURGEON_NIGHT }],
  ])('never comes %s', (_, scene) => {
    const { step, lookalike } = gather(scene)
    step(NIGHT_SECONDS, () => lookalike.view() !== null)
    expect(lookalike.view()).toBeNull()
  })

  it('never comes while somebody lies on the floor', () => {
    const { step, bo, lookalike } = gather()
    bo.status = 'downed'
    step(NIGHT_SECONDS, () => lookalike.view() !== null)
    expect(lookalike.view()).toBeNull()
  })

  it('turns to whoever comes close and is then gone with a sound', () => {
    const { appear, look, step, heard } = gather()
    const { finder } = appear()
    look(finder, LOOKALIKE.noticeDistance - 1)
    expect(step(0.5)).toMatchObject({ watching: finder.id })
    expect(heard()).toBe(0)
    expect(step(LOOKALIKE.turnSeconds + 0.5)).toBeNull()
    expect(heard()).toBe(1)
  })

  it('turns when a flashlight stays on it, not when somebody only looks', () => {
    const { appear, look, step } = gather()
    const { finder } = appear()
    look(finder, 9)
    finder.light = false
    expect(step(LOOKALIKE.litSeconds + 1)).toMatchObject({ watching: null })
    finder.light = true
    expect(step(LOOKALIKE.litSeconds + 0.6)).toMatchObject({ watching: finder.id })
  })

  it('lets anybody walk straight through', () => {
    const { appear, look, step } = gather()
    const { finder } = appear()
    look(finder, LOOKALIKE.touchDistance - 0.5)
    expect(step(0.5)).toBeNull()
  })

  it('leaves without a sound when nobody finds it or everybody looks away', () => {
    const { appear, look, step, heard } = gather()
    appear()
    expect(step(LOOKALIKE.unseenSeconds.before + 1)).toBeNull()
    const { finder } = appear()
    look(finder)
    expect(step(1)).not.toBeNull()
    finder.yaw += Math.PI
    expect(step(LOOKALIKE.unseenSeconds.after + 1)).toBeNull()
    expect(heard()).toBe(0)
  })

  it('is gone the moment he hunts or the real one comes or leaves', () => {
    const hunted = gather()
    hunted.appear()
    hunted.sim.monster.state = 'chase'
    expect(hunted.step(0.5)).toBeNull()
    const joined = gather()
    const { finder, copied } = joined.appear()
    copied.body = { ...finder.body }
    expect(joined.step(0.5)).toBeNull()
    const left = gather()
    left.appear().copied.status = 'left'
    expect(left.step(0.5)).toBeNull()
  })

  it('is found no more than twice a night', () => {
    const { appear, look, step, lookalike } = gather()
    for (let i = 0; i < LOOKALIKE.perNight; i++) {
      const { finder } = appear()
      look(finder)
      step(1)
      finder.yaw += Math.PI
      step(LOOKALIKE.unseenSeconds.after + 1)
    }
    step(NIGHT_SECONDS * 2, () => lookalike.view() !== null)
    expect(lookalike.view()).toBeNull()
  })

  it('is part of a real night, costs nothing while it is away and says nothing on the screen', () => {
    const { sim } = gather()
    sim.update(0.05)
    expect(sim.snapshot('a').lookalike).toBeNull()
    const event = { type: 'lookalike', ...LOBBY } as const
    expect(messageFor(event, { self: 'a', snapshot: sim.snapshot('a') })).toBeNull()
    const [[, options]] = cuesFor(event, { self: 'a', monster: { x: 0, y: 0, z: 0, occluded: 0 } })
    expect(options).toMatchObject({ x: LOBBY.x, z: LOBBY.z })
  })
})

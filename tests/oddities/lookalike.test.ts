import { describe, expect, it } from 'vitest'
import { doors } from '../../shared/map/building.ts'
import { Lookalike, corners } from '../../shared/oddities/lookalike.ts'
import { bearing, distance } from '../../shared/common/math.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { LOOKALIKE, NIGHT_SECONDS } from '../../shared/game/rules.ts'
import { findFirstNight, SURGEON_NIGHT } from '../support/nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { Shout } from '../../shared/player/shouts.ts'
import type { MonsterState } from '../../shared/game/state.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { getMessage } from '../../src/ui/hud/messages.ts'
import type { Body } from '../../shared/map/world.ts'
import { LOBBY } from '../support/places.ts'

const STEP = 0.1
const faraway = { floor: 1, x: 92, z: 8 }

type Scene = { night?: number; mate?: Body | null; state?: MonsterState; seed?: number; recorded?: Shout }

function gather({ night = findFirstNight('lookalike'), mate = faraway, state = 'patrol', seed = 5, recorded }: Scene = {}) {
  const sim = new Simulation(3)
  const ada = sim.addPlayer('a', 'Ada')!
  const bo = mate && sim.addPlayer('b', 'Bo')!
  sim.startNight(night)
  sim.monster.state = state
  ada.body = { ...LOBBY }
  if (bo) bo.body = { ...mate }
  if (recorded) sim.voices.learn('b', recorded)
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
  const heard = () => sim.drain().flatMap((event) => (event.type === 'lookalike' ? [event.act] : []))
  const calls = () => sim.drain().flatMap((event) => (event.type === 'mimic' ? [event] : []))
  return { sim, bo: bo as Player, lookalike, step, appear, look, heard, calls }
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
    ['on the first nights', { night: findFirstNight('lookalike') - 1 }],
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

  it('turns to whoever comes close and then lunges at them', () => {
    const { appear, look, step, heard } = gather()
    const { finder } = appear()
    look(finder, LOOKALIKE.noticeDistance - 1)
    expect(step(0.5)).toMatchObject({ watching: finder.id })
    expect(heard()).toEqual([])
    expect(step(LOOKALIKE.turnSeconds + 0.5)).toBeNull()
    expect(heard()).toEqual(['lunged'])
  })

  it('turns to whoever keeps looking, and sooner when their flashlight is on', () => {
    const { appear, look, step } = gather()
    const { finder } = appear()
    look(finder, 9)
    finder.light = false
    expect(step(LOOKALIKE.staredSeconds - 0.5)).toMatchObject({ watching: null })
    expect(step(1.2)).toMatchObject({ watching: finder.id })
    const lit = gather()
    const { finder: bright } = lit.appear()
    lit.look(bright, 9)
    bright.light = true
    expect(lit.step(LOOKALIKE.staredSeconds / 2 + 0.8)).toMatchObject({ watching: bright.id })
  })

  it('lunges at whoever touches it, and hurts nobody', () => {
    const { sim, appear, look, step } = gather()
    const { finder } = appear()
    finder.bag.push('can')
    const bags = sim.standing().map(({ bag }) => [...bag])
    look(finder, LOOKALIKE.touchDistance - 0.5)
    expect(step(0.5)).toBeNull()
    expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'lookalike', act: 'lunged', player: finder.id }))
    expect(finder.status).toBe('active')
    expect(sim.standing().map(({ bag }) => bag)).toEqual(bags)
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
    expect(heard()).toEqual([])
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

  it.each<['silent' | 'recorded', Scene]>([
    ['silent', {}],
    ['recorded', { recorded: 'come' }],
  ])('is found only a few times a night when the team is %s', (team, scene) => {
    const { appear, look, step, lookalike } = gather(scene)
    for (let i = 0; i < LOOKALIKE[team].perNight; i++) {
      const { finder } = appear()
      look(finder)
      step(1)
      finder.yaw += Math.PI
      step(LOOKALIKE.unseenSeconds.after + 1)
    }
    step(NIGHT_SECONDS * 2, () => lookalike.view() !== null)
    expect(lookalike.view()).toBeNull()
  })

  it('calls from where it stands, and once more when nobody has found it', () => {
    const { appear, step, calls } = gather()
    const { view } = appear()
    step(STEP)
    const [first] = calls()
    expect(first).toMatchObject({ player: view.player, floor: view.floor, x: view.x, z: view.z })
    expect(['come', 'help']).toContain(first.call)
    step(LOOKALIKE.callSeconds - 1)
    expect(calls()).toEqual([])
    step(LOOKALIKE.unseenSeconds.before)
    expect(calls()).toEqual([first])
  })

  it('says nothing more to somebody who has found it', () => {
    const { appear, look, step, calls } = gather()
    const { finder } = appear()
    step(STEP)
    expect(calls()).toHaveLength(1)
    look(finder, 9)
    finder.light = false
    step(1)
    finder.yaw += Math.PI
    step(LOOKALIKE.callSeconds)
    expect(calls()).toEqual([])
  })

  it.each([1, 2, 3, 4, 5, 6])('uses the call somebody has recorded from the first night, seed %i', (seed) => {
    const { appear, step, calls } = gather({ night: 1, recorded: 'quiet', seed })
    expect(appear().view.player).toBe('b')
    step(STEP)
    expect(calls()).toMatchObject([{ player: 'b', call: 'quiet' }])
  })

  it('comes no more on the first nights when the recordings are gone', () => {
    const { sim, step, lookalike } = gather({ night: 1, recorded: 'come' })
    sim.voices.forget('b')
    step(NIGHT_SECONDS, () => lookalike.view() !== null)
    expect(lookalike.view()).toBeNull()
  })

  it('is given away when the real one calls out, and only then', () => {
    const { sim, heard } = gather({ night: 1, recorded: 'come' })
    for (let time = 0; time < NIGHT_SECONDS && !sim.lookalike.view(); time += STEP) {
      sim.monster.state = 'patrol'
      sim.lookalike.update(STEP, sim.standing().map(({ id, body, yaw, light }) => ({ ...body, id, yaw, light })))
    }
    heard()
    sim.act('a', { type: 'shout', call: 'come' })
    expect(sim.lookalike.view()).not.toBeNull()
    sim.act('b', { type: 'shout', call: 'come' })
    expect(sim.lookalike.view()).toBeNull()
    expect(heard()).toEqual(['gone'])
  })

  it('is part of a real night, costs nothing while it is away and says nothing on the screen', () => {
    const { sim } = gather()
    sim.update(0.05)
    expect(sim.snapshot('a').lookalike).toBeNull()
    const event = { type: 'lookalike', act: 'gone', player: null, ...LOBBY } as const
    expect(getMessage(event, { self: 'a', snapshot: sim.snapshot('a') })).toBeNull()
    const [[, options]] = listCues(event, { self: 'a', monster: { x: 0, y: 0, z: 0, occluded: 0 } })
    expect(options).toMatchObject({ x: LOBBY.x, z: LOBBY.z })
    const lunge = { ...event, act: 'lunged', player: 'a' } as const
    const [mine, others] = ['a', 'b'].map((self) => listCues(lunge, { self, monster: { x: 0, y: 0, z: 0, occluded: 0 } }))
    expect(mine.length).toBeGreaterThan(others.length)
    expect(others[0][0]).toBe('inhaledSpeech')
  })
})

import { describe, expect, it } from 'vitest'
import { Mimic } from '../../shared/monster/mimic.ts'
import { MIMIC, SHOUT } from '../../shared/game/rules.ts'
import { findFirstNight } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { strings } from '../../src/locales/strings.ts'
import { getMessage } from '../../src/ui/hud/messages.ts'

const lair = { floor: 1, x: 40, z: 6 } as const

function haunt({ night = findFirstNight('mimic'), near = 15, far = SHOUT.reach + 10 } = {}) {
  const sim = new Simulation(3)
  const ada = sim.addPlayer('a', 'Ada')!
  const bo = sim.addPlayer('b', 'Bo')!
  sim.startNight(night)
  sim.monster.state = 'patrol'
  sim.monster.body = { ...lair }
  ada.body = { ...lair, x: lair.x + near }
  bo.body = { ...lair, x: lair.x + far }
  sim.drain()
  const mimic = new Mimic(sim, 5)
  const listen = (seconds: number) => {
    for (let i = 0; i < seconds; i++) mimic.update(1)
    return sim.drain().flatMap((event) => (event.type === 'mimic' ? [event] : []))
  }
  return { sim, listen }
}

describe('a borrowed voice', () => {
  it('belongs to somebody far away and comes from where he stands', () => {
    const [call] = haunt().listen(MIMIC.restSeconds.most)
    expect(call).toMatchObject({ player: 'b', ...lair })
    expect(['come', 'help']).toContain(call.call)
  })

  it('says what that somebody has recorded', () => {
    const { sim, listen } = haunt()
    sim.voices.learn('b', 'danger')
    const calls = listen(MIMIC.restSeconds.most * 3)
    expect(new Set(calls.map(({ player, call }) => `${player} ${call}`))).toEqual(new Set(['b danger']))
  })

  it('rests between the calls', () => {
    const calls = haunt().listen(MIMIC.restSeconds.most * 3)
    expect(calls.length).toBeGreaterThanOrEqual(3)
    expect(calls.length).toBeLessThanOrEqual((MIMIC.restSeconds.most * 3) / MIMIC.restSeconds.least)
  })

  it('is never heard on the first nights, by a team that stands together, by nobody or by somebody who sees him', () => {
    const seconds = MIMIC.restSeconds.most * 2
    expect(haunt({ night: findFirstNight('mimic') - 1 }).listen(seconds)).toEqual([])
    expect(haunt({ far: 12 }).listen(seconds)).toEqual([])
    expect(haunt({ near: SHOUT.reach + 5 }).listen(seconds)).toEqual([])
    expect(haunt({ near: MIMIC.nearest - 1 }).listen(seconds)).toEqual([])
  })

  it('stops while he hunts', () => {
    const { sim, listen } = haunt()
    sim.monster.state = 'chase'
    expect(listen(MIMIC.restSeconds.most * 2)).toEqual([])
  })

  it('reads like the real call but sounds deeper', () => {
    const { sim } = haunt()
    const event = { type: 'mimic', player: 'b', call: 'help', ...lair } as const
    const snapshot = sim.snapshot('a')
    expect(getMessage(event, { self: 'a', snapshot })?.text).toBe(`Bo: ${strings.shouts.help}`)
    expect(getMessage(event, { self: 'b', snapshot })).toBeNull()
    const [[sound, options]] = listCues(event, { self: 'a', monster: { x: 0, y: 0, z: 0, occluded: 0 } })
    expect(sound).toBe('shoutHelp')
    expect(options).toMatchObject({ x: lair.x, z: lair.z })
    expect(options?.rate).toBeLessThan(1)
  })
})

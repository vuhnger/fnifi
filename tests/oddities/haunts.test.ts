import { describe, expect, it, vi } from 'vitest'
import type { OddityView } from '../../shared/oddities/oddity.ts'
import type { SiteView } from '../../shared/game/state.ts'
import { Haunts, cueShots, dronesOf } from '../../src/game/fear/haunts.ts'
import { relaySite } from '../../src/game/session/relay.ts'
import { treads } from '../../src/render/player/actors.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { describeStep } from '../../src/ui/hud/objectives.ts'

const robot: OddityView = { id: 3, kind: 'robot', phase: 'roll', floor: 1, x: 10, z: 20, yaw: 0, progress: 0, variant: 0 }

function studio() {
  const loops: { name: string; stop: ReturnType<typeof vi.fn>; move: ReturnType<typeof vi.fn>; gain: ReturnType<typeof vi.fn> }[] = []
  const play = vi.fn()
  const loop = vi.fn((name: string) => {
    const handle = { name, move: vi.fn(), gain: vi.fn(), rate: vi.fn(), occlude: vi.fn(), stop: vi.fn() }
    loops.push(handle)
    return handle
  })
  return { haunts: new Haunts({ play, loop }), play, loops }
}

describe('decoy sounds', () => {
  it('follow a robot, fall quiet when it speaks and stop when it is gone', () => {
    const { haunts, loops } = studio()
    haunts.sync([robot], () => 0)
    haunts.sync([{ ...robot, x: 12 }], () => 0)
    expect(loops.map(({ name }) => name)).toEqual(['robot', 'freewheel'])
    expect(loops[0].move).toHaveBeenLastCalledWith(12, 4.5, 20)
    haunts.sync([{ ...robot, phase: 'speak' }], () => 0)
    expect(loops.every(({ stop }) => stop.mock.calls.length === 1)).toBe(true)
    haunts.sync([robot], () => 0)
    expect(loops).toHaveLength(4)
    haunts.end()
    expect(loops.slice(2).every(({ stop }) => stop.mock.calls.length === 1)).toBe(true)
  })

  it('space the shots of a cue out in time and muffle them behind walls', () => {
    const { haunts, play } = studio()
    haunts.sync([], () => 0.55)
    haunts.hear({ type: 'oddity', kind: 'robot', cue: 'robot-speak', floor: 1, x: 10, z: 20 })
    expect(play).toHaveBeenCalledTimes(1)
    expect(play.mock.calls[0][1]).toMatchObject({ x: 10, z: 20, occluded: 0.55 })
    for (let step = 0; step < 40; step++) haunts.tick(0.1)
    expect(play).toHaveBeenCalledTimes(cueShots['robot-speak'].length)
  })

  it('leave the lecture silent once the room has gone dark', () => {
    expect(dronesOf({ kind: 'lecture', phase: 'murmur' })).toHaveLength(1)
    expect(dronesOf({ kind: 'lecture', phase: 'dark' })).toEqual([])
  })
})

describe('footfalls', () => {
  it('are only heard while he stands on the floor', () => {
    expect(treads({ riding: false, cling: -1, form: 'man' })).toBe(true)
    expect(treads({ riding: false, cling: 3.2, form: 'man' })).toBe(false)
    expect(treads({ riding: true, cling: -1, form: 'man' })).toBe(false)
    expect(treads({ riding: false, cling: -1, form: 'spider' })).toBe(false)
  })
})

describe('radio', () => {
  const terminal: SiteView = { id: 7, kind: 'terminal', room: '1201', floor: 0, x: 0, z: 0, yaw: 0, state: 'held', progress: 0, latch: 0, assigned: null, holder: 'a' }
  const objective = {
    id: 1, kind: 'code', stage: 'split', left: 60, limit: 60, progress: 0, latching: false, named: null, code: '1423', roll: null, sealed: null, barriers: [], sites: [terminal],
  } as const
  const roster = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bo' }]
  type Crew = Parameters<typeof relaySite>[0]
  const crew = { objective, players: roster } as unknown as Crew

  it('is offered to the reader until these digits have been sent', () => {
    expect(relaySite(crew, 'a', null)).toBe(7)
    expect(relaySite(crew, 'a', '9999')).toBe(7)
    expect(relaySite(crew, 'a', '1423')).toBeNull()
    expect(relaySite(crew, 'b', null)).toBeNull()
  })

  it('is never offered alone or without a code', () => {
    expect(relaySite({ ...crew, players: crew.players.slice(0, 1) }, 'a', null)).toBeNull()
    expect(relaySite({ ...crew, objective: { ...objective, code: null, barriers: [], sites: [terminal] } }, 'a', null)).toBeNull()
  })

  it('leaves the digits on the task line of everyone but the reader', () => {
    expect(describeStep(objective, roster, 'b', null).text).toBe(fill(strings.steps.keypad.told, { code: '1 4 2 3' }))
    expect(describeStep(objective, roster, 'a', null).text).not.toContain('1 4 2 3')
  })
})

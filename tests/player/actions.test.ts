import { describe, expect, it, vi } from 'vitest'
import { START } from '../../shared/map/building.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { Actions } from '../../src/game/player/actions.ts'
import type { Command, Controls } from '../../src/game/player/controls.ts'
import type { Target } from '../../src/game/player/targets.ts'
import { Lookout } from '../../src/game/player/lookout.ts'
import { Walker } from '../../src/game/player/walker.ts'
import type { Session } from '../../src/game/session/session.ts'
import type { Hud } from '../../src/ui/hud/hud.ts'

function createScene() {
  const sim = new Simulation(1)
  const player = sim.addPlayer('ada', 'Ada')!
  sim.startNight(1)
  const queue: Command[] = []
  const controls = { digits: '', using: true, emotes: { close: vi.fn() }, commands: () => queue.splice(0) }
  const act = vi.fn()
  const dismiss = vi.fn(() => false)
  const pause = vi.fn()
  const walker = new Walker(player.body)
  vi.spyOn(walker, 'jump')
  const actions = new Actions(controls as unknown as Controls, { dismiss } as unknown as Hud, new Lookout(), pause)
  const obey = (commands: Command[], change: { target?: Target | null; isPaused?: boolean; isAttacked?: boolean; viewer?: string } = {}) => {
    queue.push(...commands)
    const snapshot = sim.snapshot(change.viewer)
    actions.obey({ session: { act } as unknown as Session, snapshot, self: snapshot.players[0], walker, target: null, isActive: true, isPaused: false, isAttacked: false, ...change })
  }
  return { sim, actions, walker, player, controls, act, dismiss, pause, obey }
}

const door: Target = { kind: 'door', action: { type: 'door', id: 3 } } as Target
const breaker: Target = { kind: 'breaker', action: { type: 'hold', kind: 'breaker' } } as Target
const keypad: Target = { kind: 'keypad', usable: true, action: { type: 'code', digits: '' } } as unknown as Target

describe('what a player does with the keys', () => {
  it('uses what is in front, and lets go of a hold when the key is released', () => {
    const { controls, act, obey } = createScene()
    obey(['use'], { target: door })
    expect(act.mock.calls).toEqual([[door.action]])
    obey(['use'], { target: breaker })
    obey([])
    expect(act).toHaveBeenCalledTimes(2)
    controls.using = false
    obey([])
    expect(act).toHaveBeenLastCalledWith({ type: 'release' })
  })

  it('jumps, but not while somebody else moves the player', () => {
    const { walker, player, obey } = createScene()
    player.taken = 'dragged'
    obey(['jump'])
    expect(walker.jump).not.toHaveBeenCalled()
    player.taken = null
    obey(['jump'])
    expect(walker.jump).toHaveBeenCalledOnce()
  })

  it('puts a note away before it touches anything', () => {
    const { controls, act, dismiss, obey } = createScene()
    dismiss.mockReturnValueOnce(true)
    obey(['use'], { target: door })
    expect(act).not.toHaveBeenCalled()
    expect(controls.using).toBe(false)
  })

  it('ignores every key but pause while paused or under attack', () => {
    const { actions, act, pause, obey } = createScene()
    obey(['use', 'light'], { target: door, isPaused: true })
    obey(['use', 'light'], { target: door, isAttacked: true })
    expect(act).not.toHaveBeenCalled()
    expect(actions.light).toBe(true)
    obey(['pause', 'light'])
    expect(pause).toHaveBeenCalledOnce()
    expect(actions.light).toBe(true)
  })

  it('sends a code once all four digits are typed', () => {
    const { controls, act, obey } = createScene()
    controls.digits = '123'
    obey([], { target: keypad })
    expect(act).not.toHaveBeenCalled()
    expect(controls.digits).toBe('123')
    controls.digits = '1234'
    obey([], { target: keypad })
    expect(act).toHaveBeenCalledWith({ type: 'code', digits: '1234' })
    expect(controls.digits).toBe('')
  })

  it('starts every night with the light on and the bottle in hand', () => {
    const { actions, obey } = createScene()
    obey(['light'])
    actions.aired = '1234'
    expect(actions.light).toBe(false)
    actions.reset()
    expect(actions).toMatchObject({ light: true, tool: 'bottle', aired: null })
  })

  it('marks where the lookout aims, and only for a lookout', () => {
    const { sim, player, act, obey } = createScene()
    sim.addPlayer('bo', 'Bo')!.status = 'active'
    obey(['use'], { viewer: 'ada' })
    expect(act).not.toHaveBeenCalled()
    player.status = 'downed'
    obey(['use'], { viewer: 'ada' })
    expect(act.mock.calls).toEqual([[{ type: 'mark', ...START }]])
  })
})

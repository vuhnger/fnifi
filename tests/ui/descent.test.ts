import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ACTION_REACH } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { Fixture } from '../../shared/map/replica.ts'
import { CONSOLE, CONSOLE_SEAT, TELETYPE, TELETYPE_FRONT } from '../../shared/map/terminals.ts'
import { World } from '../../shared/map/world.ts'
import { syncReplica } from '../../src/game/objectives/replicaSync.ts'
import { Actions } from '../../src/game/player/actions.ts'
import type { Command, Controls } from '../../src/game/player/controls.ts'
import { type Surroundings, findTarget } from '../../src/game/player/targets.ts'
import { Lookout } from '../../src/game/player/lookout.ts'
import { Walker } from '../../src/game/player/walker.ts'
import { deepestLevel, recordLevel } from '../../src/game/session/depth.ts'
import type { Session } from '../../src/game/session/session.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { describeDepth, describeDescentEvent } from '../../src/ui/hud/descent.ts'
import type { Hud } from '../../src/ui/hud/hud.ts'
import { canUse, describeTarget } from '../../src/ui/hud/prompts.ts'
import { describeTask } from '../../src/ui/hud/task.ts'
import { crew, enter, operate, findRun } from '../support/visitor.ts'

const { depth, prompts, tasks, toasts } = strings.descent

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, String(value)) })
})

function look(sim: Simulation, id: string, from: { floor: number; x: number; z: number }, to: { x: number; z: number }) {
  const snapshot = sim.snapshot(id)
  const world = new World()
  syncReplica(world, snapshot.descent.run)
  const self = snapshot.players.find((player) => player.id === id)!
  const view = { floor: from.floor, x: from.x, z: from.z, eye: from.floor * 4 + 1.62, yaw: Math.atan2(to.x - from.x, to.z - from.z), pitch: -0.4 }
  const target = findTarget(view, { ...snapshot, world, self, items: [], powered: true, exitOpen: false } as unknown as Surroundings)
  return target && { target, text: describeTarget(target, self), isUsable: canUse(target) }
}

const lookAt = (sim: Simulation, id: string, { x, z, yaw }: Fixture) => look(sim, id, { floor: sim.players.get(id)!.body.floor, x: x + Math.sin(yaw) * 0.9, z: z + Math.cos(yaw) * 0.9 }, { x, z })
const readTask = (sim: Simulation, id: string) => describeTask(sim.snapshot(id), id, null)!

describe('what a player is told', () => {
  it('at the two seats in Terminalstua', () => {
    const { sim, players: [ada, ben] } = crew(2)
    expect(look(sim, ada.id, TELETYPE_FRONT, TELETYPE)).toMatchObject({ target: { kind: 'teletype' }, text: prompts.teletype.enter, isUsable: true })
    expect(look(sim, ada.id, CONSOLE_SEAT.stand, CONSOLE)).toMatchObject({ target: { kind: 'console' }, text: prompts.console, isUsable: true })
    operate(sim, ben)
    expect(look(sim, ada.id, CONSOLE_SEAT.stand, CONSOLE)).toMatchObject({ text: prompts.consoleTaken, isUsable: false })
    expect(readTask(sim, ben.id).text).toBe(tasks.wait)
    enter(sim, ada)
    expect(readTask(sim, ben.id).text).toBe(tasks.guide)
  })

  it('on the way through a level, one step at a time', () => {
    const { sim, player: { id } } = crew(1)
    enter(sim, sim.players.get(id)!)
    const run = sim.descent['run']!
    const { punches, reader, stairs, terminal } = run.replica.layout
    const task = readTask(sim, id)
    expect(task).toMatchObject({ text: tasks.punch })
    expect(task.places).toHaveLength(run.needed)
    expect(lookAt(sim, id, terminal)).toMatchObject({ text: prompts.teletype.leave })
    expect(lookAt(sim, id, punches[0])).toMatchObject({ target: { kind: 'punch', action: { punch: 0 } }, isUsable: true })
    expect(lookAt(sim, id, reader)).toMatchObject({ text: fill(prompts.hungry, { count: run.needed }), isUsable: false })
    expect(lookAt(sim, id, stairs)).toMatchObject({ text: prompts.gateShut, isUsable: false })
    run.punches[0] = 1
    run.cards = run.needed
    expect(lookAt(sim, id, punches[0])).toMatchObject({ text: prompts.punched, isUsable: false })
    expect(readTask(sim, id).text).toBe(tasks.feed)
    expect(lookAt(sim, id, reader)).toMatchObject({ isUsable: true })
    run.isFed = true
    expect(readTask(sim, id).text).toBe(tasks.descend)
    expect(lookAt(sim, id, stairs)).toMatchObject({ text: prompts.gateOpen, isUsable: true })
    expect(look(sim, id, { floor: sim.players.get(id)!.body.floor, ...terminal, x: terminal.x + ACTION_REACH * 3 }, terminal)).toBeNull()
  })

  it('about the depth, only where it matters, and the deepest level is kept', () => {
    const { sim, players: [ada, ben] } = crew(2)
    const read = (id: string) => describeDepth(sim.snapshot(id).descent, { id, floor: sim.players.get(id)!.body.floor as 0 }, null)
    enter(sim, ada)
    expect(read(ada.id)).toBe(fill(depth, { level: 1, deepest: 1 }))
    expect(read(ben.id)).toBe('')
    recordLevel(5)
    recordLevel(3)
    expect(deepestLevel()).toBe(5)
    expect(read(ada.id)).toBe(fill(depth, { level: 1, deepest: 5 }))
  })

  it('when something happens, without a word about what lives there', () => {
    const { sim, players: [ada, ben] } = crew(2)
    const about = (act: 'entered' | 'card' | 'doors', self: string) => describeDescentEvent({ type: 'descent', act, player: ada.id }, { self, snapshot: sim.snapshot(self) })?.text ?? null
    expect(about('entered', ada.id)).toBe(toasts.entered.own)
    expect(about('entered', ben.id)).toBe(fill(toasts.entered.other, { name: ada.name }))
    expect([about('card', ada.id), about('doors', ben.id)]).toEqual([null, null])
    expect(describeDescentEvent({ type: 'descent', act: 'found', player: null }, { self: ada.id, snapshot: sim.snapshot(ada.id) })?.text).toContain('Terminalstua')
  })
})

describe('the copy the browser keeps', () => {
  it('is the one the simulation uses, with the same doors shut, and goes away again', () => {
    const { sim, players: [ada, ben] } = crew(2)
    const world = new World()
    enter(sim, ada)
    operate(sim, ben)
    syncReplica(world, sim.snapshot(ada.id).descent.run)
    const kept = world.replica!
    expect(kept.layout).toEqual(sim.world.replica!.layout)
    sim.act(ben.id, { type: 'command', room: kept.layout.rooms[1].number, order: 'doors' })
    syncReplica(world, sim.snapshot(ada.id).descent.run)
    expect(world.replica).toBe(kept)
    expect([...kept.shut]).toEqual([1])
    syncReplica(world, null)
    expect(world.replica).toBeNull()
  })
})

describe('typing at the console', () => {
  it('sends a room and an order, and starts over after a key that means nothing', () => {
    const { sim, players: [ada, ben] } = crew(2)
    operate(sim, ben)
    enter(sim, ada)
    const room = findRun(sim) && sim.world.replica!.layout.rooms[2].number
    const controls = { digits: '', using: false, emotes: { close: vi.fn() }, commands: (): Command[] => [] }
    const act = vi.fn()
    const actions = new Actions(controls as unknown as Controls, { dismiss: () => false } as unknown as Hud, new Lookout(), vi.fn())
    const type = (digits: string) => {
      controls.digits = digits
      const snapshot = sim.snapshot(ben.id)
      actions.obey({ session: { act } as unknown as Session, snapshot, self: snapshot.players.find(({ id }) => id === ben.id)!, walker: new Walker(ben.body), target: null, isActive: true, isPaused: false, isAttacked: false })
    }
    type(room)
    expect([act.mock.calls.length, controls.digits]).toEqual([0, room])
    type(`${room}1`)
    type(`${room}2`)
    type(`${room}7`)
    expect(act.mock.calls).toEqual([[{ type: 'command', room, order: 'doors' }], [{ type: 'command', room, order: 'lamp' }]])
    expect(controls.digits).toBe('')
  })
})

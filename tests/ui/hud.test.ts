import { describe, expect, it } from 'vitest'
import { START, roomAt } from '../../shared/map/building.ts'
import { EXIT_KEY } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { DOORSTEP } from '../../shared/map/bliss.ts'
import type { FinaleView, PlayerView, GameEvent, SiteView, Snapshot } from '../../shared/game/state.ts'
import type { Target } from '../../src/game/player/targets.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { describeQuota } from '../../src/ui/hud/bottleCount.ts'
import { describeDeliveries } from '../../src/ui/hud/deliveries.ts'
import { describeCondition } from '../../src/ui/hud/hud.ts'
import { messageFor } from '../../src/ui/hud/messages.ts'
import { defaultBindings } from '../../src/game/player/bindings.ts'
import { listFirstKeys } from '../../src/ui/keys.ts'
import { canUse, describeTarget } from '../../src/ui/hud/prompts.ts'
import { describeTask } from '../../src/ui/hud/task.ts'

const { toasts, prompts, hud } = strings

function hear(event: GameEvent, self = 'a', change: Partial<Snapshot> = {}) {
  const sim = new Simulation(1)
  sim.addPlayer('a', 'Ada')
  sim.addPlayer('b', 'Bo')
  sim.startNight(1)
  return messageFor(event, { self, snapshot: { ...sim.snapshot(self), ...change } })
}

describe('messages', () => {
  it('tells only the player whose bag is full', () => {
    expect(hear({ type: 'full', player: 'a', kind: 'bottle' })?.text).toBe(toasts.full)
    expect(hear({ type: 'full', player: 'a', kind: 'laptop' })?.text).toBe(toasts.fullGadget)
    expect(hear({ type: 'full', player: 'b', kind: 'bottle' })).toBeNull()
  })

  it('says which machine a bottle goes to, only to whoever picked it up and never during a finale', () => {
    const pickup: GameEvent = { type: 'pickup', player: 'a', kind: 'can', note: 0, machine: 3 }
    expect(hear(pickup)?.text).toContain(strings.machines[3])
    expect(hear(pickup, 'b')).toBeNull()
    expect(hear(pickup, 'a', { finale: {} as FinaleView })).toBeNull()
  })

  it('lists what is left to deliver, one entry per machine', () => {
    const list = (deliveries: number[], finale: FinaleView | null = null) => describeDeliveries({ finale }, { deliveries })
    expect(list([3, 1, 3])).toEqual([`1 ${strings.machines[1]}`, `2 ${strings.machines[3]}`])
    expect(list([])).toEqual([])
    expect(list([3], {} as FinaleView)).toEqual([])
  })

  it('tells everybody about the sack, and only the player who is haunted what happens below', () => {
    expect(hear({ type: 'sack', act: 'hinted' })?.text).toBe(toasts.sacks)
    expect(hear({ type: 'sack', act: 'clinked', floor: -2, x: 20, z: 10 })).toBeNull()
    const haunt = { type: 'haunt', player: 'a', floor: -2, x: 20, z: 10 } as const
    for (const act of ['entered', 'taken', 'woke', 'expelled'] as const) {
      expect(hear({ ...haunt, act })?.text).toBe(toasts.below[act])
      expect(hear({ ...haunt, act }, 'b')).toBeNull()
    }
    expect(hear({ ...haunt, act: 'lid' })).toBeNull()
    expect(hear({ ...haunt, ...START, act: 'call', as: 'b', call: 'help' })?.text).toContain('Bo')
  })

  it('names the teammate who was caught and stays silent about yourself', () => {
    expect(hear({ type: 'caught', player: 'b', fatal: false })?.text).toContain('Bo')
    expect(hear({ type: 'caught', player: 'a', fatal: false })).toBeNull()
  })

  it('passes on over the phone where he is, and something else while he is away', () => {
    const answer: GameEvent = { type: 'touch', touch: 1, outcome: 'answeredPhone', line: 0, player: 'a', ...START }
    const { monster } = new Simulation(1).snapshot('a')
    expect(hear(answer, 'a', { monster: { ...monster, ...START, state: 'patrol' } })?.text).toContain(`${roomAt(START.floor, START.x, START.z)!.name}, floor ${START.floor + 1}`)
    expect(hear(answer, 'a', { monster: { ...monster, state: 'absent' } })?.text).toBe(strings.touches.strangeVoice[0])
    expect(hear(answer, 'b')).toBeNull()
  })

  it('names an objective when it starts, but leaves the word to the fight during one', () => {
    const start = { type: 'objective', id: 1, kind: 'code', state: 'started' } as const
    expect(hear(start)?.text).toBe(strings.objectives.code.started)
    expect(hear(start, 'a', { finale: { foe: 'pantemannen', stage: 0 } as FinaleView })).toBeNull()
  })

  it('promises a truce for a completed objective, but not during a fight', () => {
    const done = { type: 'objective', id: 1, kind: 'code', state: 'completed' } as const
    const line = strings.objectives.code.completed
    expect(hear(done)?.text).toBe(fill(toasts.truce, { line }))
    expect(hear(done, 'a', { finale: { foe: 'pantemannen', stage: 0 } as FinaleView })?.text).toBe(line)
  })

  it('teaches everybody that the guard robot only sees light, and tells who lost bottles to it', () => {
    const event = { type: 'guardRobot', count: 3, floor: 0, x: 92, z: 8 } as const
    expect(hear({ ...event, act: 'arrived', player: null })?.text).toBe(toasts.guardRobot.arrived)
    expect(hear({ ...event, act: 'spotted', player: 'a' })?.text).toBe(toasts.guardRobot.spotted)
    expect(hear({ ...event, act: 'spotted', player: 'a' }, 'b')).toBeNull()
    expect(hear({ ...event, act: 'taken', player: 'a' })?.text).toBe(toasts.guardRobot.taken)
    expect(hear({ ...event, act: 'taken', player: 'a' }, 'b')?.text).toContain('Ada')
    expect(hear({ ...event, act: 'locked', player: null, floor: 4 })).toBeNull()
  })

  it('tells who the drone is after, and when he is back', () => {
    const event = { type: 'drone', floor: 0, x: 92, z: 8 } as const
    expect(hear({ ...event, act: 'locked', player: 'a' })?.text).toBe(toasts.drone.locked)
    expect(hear({ ...event, act: 'locked', player: 'a' }, 'b')?.text).toContain('Ada')
    expect(hear({ ...event, act: 'aim', player: 'a' })?.text).toBe(toasts.drone.aim)
    expect(hear({ ...event, act: 'aim', player: 'a' }, 'b')).toBeNull()
    expect(hear({ ...event, act: 'blast', player: null })?.text).toBe(toasts.drone.missed)
    expect(hear({ ...event, act: 'blast', player: 'a' }, 'b')).toBeNull()
    expect(hear({ type: 'caught', player: 'a', fatal: false, by: 'drone' }, 'b')?.text).toBe(fill(toasts.drone.hitOther, { name: 'Ada' }))
  })

  it('says where the key is when the entrance needs one, and when it is turned', () => {
    expect(hear({ type: 'quota' })?.text).toBe(toasts.quota)
    expect(hear({ type: 'quota' }, 'a', { night: EXIT_KEY.fromNight })?.text).toBe(toasts.quotaKey.dumpster)
    expect(hear({ type: 'quota' }, 'a', { night: EXIT_KEY.inTubFrom })?.text).toBe(toasts.quotaKey.tub)
    expect(hear({ type: 'key', player: 'a' })?.text).toBe(toasts.keyTurned)
  })

  it('warns a player who coughs in Bliss, and nobody else or anywhere else', () => {
    const cough = { type: 'cough', player: 'a', floor: 2, x: 72, z: 3 } as const
    expect(hear(cough)?.text).toBe(toasts.reeks)
    expect(hear(cough, 'b')).toBeNull()
    expect(hear({ ...cough, x: DOORSTEP.x, z: DOORSTEP.z })).toBeNull()
  })

  it('tells the team who passed out, and blames the stench instead of him when you come round', () => {
    expect(hear({ type: 'fainted', player: 'a', fatal: false })?.text).toBe(toasts.fainted)
    expect(hear({ type: 'fainted', player: 'a', fatal: false }, 'b')?.text).toContain('Ada')
    const sim = new Simulation(1)
    sim.addPlayer('a', 'Ada')
    sim.startNight(1)
    const [self] = sim.snapshot('a').players
    const wake = (stench: number) => hear({ type: 'revived', player: 'a', spared: true }, 'a', { players: [{ ...self, stench }] })?.text
    expect([wake(0), wake(0.9)]).toEqual([toasts.mercy, toasts.aired])
  })

  it('tells the thief that he knows and the others who did it, but not before he screams', () => {
    const theft = (act: 'taken' | 'scream' | 'calm') => ({ type: 'theft', act, player: 'a' }) as const
    expect([hear(theft('taken')), hear(theft('taken'), 'b')]).toEqual([null, null])
    expect(hear(theft('scream'))?.text).toBe(toasts.thief)
    expect(hear(theft('scream'), 'b')?.text).toContain('Ada')
    expect(hear(theft('calm'))?.text).toBe(toasts.escaped)
    expect(hear(theft('calm'), 'b')).toBeNull()
  })

  it('tells everyone which room and floor the access card was lost in', () => {
    const text = hear({ type: 'card', act: 'lost', ...START })?.text
    expect(text).toContain(roomAt(START.floor, START.x, START.z)!.name)
    expect(text).toContain(`floor ${START.floor + 1}`)
  })

  it('captions him only for those close enough to hear him', () => {
    const { monster } = new Simulation(1).snapshot('a')
    const voice = { type: 'voice', line: 'mutter' } as const
    const at = (x: number, floor = START.floor) => hear(voice, 'a', { monster: { ...monster, ...START, state: 'patrol', x: START.x + x, floor } })
    expect(at(5)?.isCaption).toBe(true)
    expect(at(60)).toBeNull()
    expect(at(0, 2)).toBeNull()
  })

  it('does not tell anyone that he has given up', () => expect(hear({ type: 'escaped' })).toBeNull())

  it('counts a sack as the bottles in it at every machine', () => expect(describeTarget({ kind: 'machine', machine: 1, ready: 'feed', action: { type: 'hold', kind: 'machine' } }, { bag: ['can', 'sack', 'can'], deliveries: [1, 3] })).toContain('3'))
  it('has nothing to say about a door', () => expect(hear({ type: 'door', door: 0, slam: false, open: true } as GameEvent)).toBeNull())
})

describe('prompts', () => {
  const empty = { bag: [], deliveries: [] }
  const door = (locked: boolean, open = false): Target => ({ kind: 'door', open, locked, card: null, action: { type: 'door', id: 0 } })
  const machine = (ready: 'feed' | 'elsewhere' | 'empty' | 'dark' | 'off'): Target => ({ kind: 'machine', machine: 1, ready, action: { type: 'hold', kind: 'machine' } })
  const site: SiteView = { ...START, id: 1, kind: 'switch', room: '', yaw: 0, state: 'idle', progress: 0, assigned: null, holder: null }
  const place = (usable: boolean): Target => ({ kind: 'site', site, objective: 'switches', usable, action: { type: 'hold', kind: 'objective', site: 1 } })

  it('describes a door by what using it does', () => {
    expect(describeTarget(door(false), empty)).toBe(prompts.doorOpen)
    expect(describeTarget(door(false, true), empty)).toBe(prompts.doorClose)
    expect(describeTarget(door(true), empty)).toBe(prompts.doorLocked)
  })

  it('says whether the access card for the office is in the bag', () => {
    const office = (card: 'held' | 'missing') => ({ ...door(true), card }) as Target
    expect(describeTarget(office('missing'), empty)).toBe(prompts.card.missing)
    expect(describeTarget(office('held'), { bag: ['card'], deliveries: [] })).toBe(prompts.card.held)
  })

  it('counts only the bottles that belong in the machine', () => expect(describeTarget(machine('feed'), { bag: ['can', 'note', 'bottle', 'can'], deliveries: [1, 1, 3] })).toContain('2'))


  it('says why a machine or a place cannot be used', () => {
    expect(describeTarget(machine('dark'), empty)).toBe(prompts.machineDark)
    expect(describeTarget(machine('elsewhere'), { bag: ['can'], deliveries: [3] })).toBe(prompts.machineElsewhere)
    expect(describeTarget(place(false), empty)).not.toBe(describeTarget(place(true), empty))
  })

  it('names the floor a lift button leads to, and offers the key only when the lift will go', () => {
    const lift = (state: Extract<Target, { kind: 'lift' }>['state']): Target => ({ kind: 'lift', floor: 6, state, action: { type: 'lift', floor: 6 } })
    expect(describeTarget(lift('ride'), empty)).toContain('7')
    expect((['call', 'ride', 'coming', 'locked', 'dark'] as const).filter((state) => canUse(lift(state)))).toEqual(['call', 'ride'])
  })

  it('offers the key at the 3D printer only when it is ready', () => {
    const stages = ['empty', 'printing', 'dark'] as const
    const printer = (stage: (typeof stages)[number]): Target => ({ kind: 'filamentPrinter', stage, action: { type: 'print' } })
    expect(stages.filter((stage) => canUse(printer(stage)))).toEqual(['empty'])
    expect(new Set(stages.map((stage) => describeTarget(printer(stage), empty))).size).toBe(3)
  })

  it('offers the key only for what can be used', () => {
    expect([door(false), machine('feed'), place(true)].map(canUse)).toEqual([true, true, true])
    expect([door(true), machine('dark'), machine('empty'), machine('elsewhere'), place(false)].map(canUse)).toEqual([false, false, false, false, false])
  })
})

describe('the line about yourself', () => {
  const describeSelf = (status: PlayerView['status'], spectating: string | null) => describeCondition({ snapshot: { night: 1, players: [] }, self: { id: 'a', status, bleed: 0, recovering: false, bag: [] }, spectating, isReconnecting: false }, 'V', 'G')

  it('tells a player who got out that they did, and never that they wake up again', () => {
    expect(describeSelf('left', 'Ada')).toBe(fill(hud.outWith, { name: 'Ada' }))
    expect(describeSelf('left', null)).toBe(hud.out)
    expect(describeSelf('dead', 'Ada')).toBe(fill(hud.spectating, { name: 'Ada', seconds: 0 }))
  })

  it('tells only the player being helped up who is helping', () => {
    const sim = new Simulation(3)
    const [ada, bo] = [sim.addPlayer('a', 'Ada')!, sim.addPlayer('b', 'Bo')!]
    const cleo = sim.addPlayer('c', 'Cleo')!
    sim.startNight(1)
    sim.capture(ada)
    sim.capture(cleo)
    const describe = (id: string) => {
      const snapshot = sim.snapshot(id)
      return describeCondition({ snapshot, self: snapshot.players.find((player) => player.id === id)!, spectating: null, isReconnecting: false }, 'V', 'G')
    }
    const alone = describe('a')
    bo.body = { ...ada.body }
    sim.act('b', { type: 'hold', kind: 'revive', player: 'a' })
    expect(alone).toBe(fill(hud.downed, { seconds: Math.ceil(ada.bleed), key: 'V' }))
    expect(describe('a')).toBe(fill(hud.helped, { name: 'Bo' }))
    expect(describe('c')).toBe(fill(hud.downed, { seconds: Math.ceil(cleo.bleed), key: 'V' }))
    cleo.bag = ['drink']
    expect(describe('c')).toBe(fill(hud.downedDrink, { seconds: Math.ceil(cleo.bleed), key: 'G' }))
  })

  it('keeps counting bottles after the entrance opens, and names the entrance when there is nothing to count', () => {
    expect(describeQuota({ exitOpen: true, deposited: 9, quota: 8 })).toBe(fill(hud.quota, { count: 9, quota: 8 }))
    expect(describeQuota({ exitOpen: true, deposited: 0, quota: 0 })).toBe(hud.exitOpen)
    expect(describeQuota({ exitOpen: false, deposited: 0, quota: 0 })).toBe('')
  })
})

describe('the task card', () => {
  const finale = (stage: number, progress = 0) => ({ objective: null, possession: null, players: [], finale: { foe: 'pantemannen', stage, progress } as unknown as FinaleView })

  it('names every stage of the fight and says how far it is', () => {
    const tasks = strings.finale.pantemannen.map((_, stage) => describeTask(finale(stage), 'a', null)!)
    expect(tasks.map(({ text, share }) => ({ text, share }))).toEqual(strings.finale.pantemannen.map(({ text }) => ({ text, share: null })))
    expect(new Set(tasks.map(({ icon }) => icon)).size).toBe(tasks.length)
    expect(describeTask(finale(1, 0.5), 'a', null)?.share).toBe(0.5)
  })

  it('does not ask a player who is alone to aim together', () => {
    const [alone, downed] = [{ id: 'a', status: 'active', bag: [] }, { id: 'b', status: 'downed', bag: [] }] as unknown as PlayerView[]
    const together = [alone, { ...alone, id: 'b' }]
    const withHidden = [alone, { ...alone, id: 'b', status: 'hidden' as const }]
    expect(describeTask({ ...finale(1), players: [alone, downed] }, 'a', null)?.text).toBe(strings.finale.pantemannen[1].alone)
    expect(describeTask({ ...finale(1), players: together }, 'a', null)?.text).toBe(strings.finale.pantemannen[1].text)
    expect(describeTask({ ...finale(1), players: withHidden }, 'a', null)?.text).toBe(strings.finale.pantemannen[1].text)
  })

  it('does not send anyone to the machine for a bottle that a teammate carries', () => {
    const players = [{ id: 'a', status: 'active', bag: [] }, { id: 'b', status: 'active', bag: ['last'] }] as unknown as PlayerView[]
    expect(describeTask({ ...finale(3), players }, 'a', null)?.text).toBe(strings.finale.pantemannen[3].carried)
  })

  it.each([['active', strings.guide.collect], ['hidden', undefined], ['downed', undefined]])('tells a player who is %s what to do before there is a bottle to point at', (status, text) => {
    const players = [{ id: 'a', status, bag: [] }] as unknown as PlayerView[]
    expect(describeTask({ objective: null, finale: null, possession: null, players }, 'a', null)?.text).toBe(text)
  })

  it('puts an urgent goal before the stage, and leaves it to the sounds to say that he is coming', () => {
    expect(describeTask(finale(1), 'a', { kind: 'hide', room: '', distance: 4, place: { floor: 0, x: 0, z: 0 }, path: [], ahead: { floor: 0, x: 0, z: 0 } })).toMatchObject({ icon: 'hide', tone: 'danger', text: '' })
  })

  it('shows every place in the objective, which one is yours and how much time is left', () => {
    const sim = new Simulation(1)
    sim.addPlayer('a', 'Ada')
    sim.startNight(1)
    sim.monster.arrive = () => undefined
    expect(sim.objectives.launch('switches')).toBe(true)
    sim.update(0.05)
    const { objective, players } = sim.snapshot('a')
    const show = (change: Partial<SiteView>, left = objective!.limit / 2) => describeTask({ objective: { ...objective!, left, sites: [{ ...objective!.sites[0], ...change }, ...objective!.sites.slice(1)] }, finale: null, possession: null, players }, 'a', null)!
    expect(show({})).toMatchObject({ icon: 'switch', tone: 'goal', share: 0.5 })
    expect(show({}).places.filter(({ isOwn }) => isOwn)).toHaveLength(1)
    expect(show({}, 5)).toMatchObject({ tone: 'danger', left: 5 })
    const states = [{ state: 'done' }, { state: 'engaged' }, { state: 'held', holder: 'a' }] as const
    expect(states.map((change) => show(change).places[0].state)).toEqual(['done', 'busy', 'open'])
  })

  it('never says more than a glance can take in', () => {
    const { steps, guide, finale } = strings
    const lines = [guide, steps, finale].flatMap(function read(value: unknown): string[] {
      return typeof value === 'string' ? [value] : Object.entries(value as object).filter(([key]) => key !== 'started').flatMap(([, inner]) => read(inner))
    })
    expect(lines.filter((line) => line.split(' ').length > 7)).toEqual([])
  })

  it('announces the stage that begins', () => {
    expect(hear({ type: 'stage', foe: 'pantemannen', stage: 1 })?.text).toBe(strings.finale.pantemannen[1].started)
  })
})

describe('the keys on the first card', () => {
  it('names the calls only when there is somebody to hear them', () => {
    const list = (playerCount: number) => listFirstKeys(defaultBindings, playerCount).map(([key]) => key)
    expect(list(1)).not.toContain('Z X V B')
    expect(list(2)).toEqual([...list(1), 'Z X V B'])
  })

  it('follow the keys the player chose', () => {
    const list = listFirstKeys({ ...defaultBindings, forward: 'KeyI', sprint: 'KeyC', crouch: 'Shift' }, 1)
    expect(list[0]).toEqual(['I A S D', strings.controls.walk])
    expect(list).toContainEqual(['Shift', strings.controls.actions.crouch])
  })
})

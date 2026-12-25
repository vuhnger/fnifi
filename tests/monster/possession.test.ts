import { describe, expect, it } from 'vitest'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { findPath } from '../../shared/map/nav.ts'
import { BLISS, DOORSTEP } from '../../shared/monster/stench.ts'
import { POSSESSION } from '../../shared/game/rules.ts'
import { LIFT } from '../../shared/objects/lift.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { Action, GameEvent } from '../../shared/game/state.ts'
import { inFrontOf } from '../../shared/player/hiding.ts'
import { carry } from '../support/bot.ts'

const STEP = 1 / 20
const REFUGE = { floor: BLISS.floor, x: 75, z: 5.4 }
const seeds = [1, 2, 3, 4]

function possess(size: number, seed = 1) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, ['Omid', 'Bo', 'Ada', 'Eva', 'Liv'][index])
  sim.startNight(4)
  sim.objectives.plan = []
  const host = sim.players.get('p0')!
  sim.possession.begin(host, host.body)
  return { sim, host, others: [...sim.players.values()].slice(1) }
}

function run(sim: Simulation, seconds: number, until: () => boolean = () => false) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds && !until(); time += STEP) {
    for (const player of sim.players.values()) player.stench = 0
    sim.update(STEP)
    events.push(...sim.drain())
  }
  return events
}

const acts = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'possession' ? [event.act] : []))
const placeBefore = (sim: Simulation, player: Player, metres: number) => {
  const { body, yaw } = sim.possession
  player.body = { floor: body.floor, ...sim.world.reach(body.floor, body, yaw, metres) }
}
const hideAway = (sim: Simulation, players: readonly Player[]) => {
  for (const player of players) player.body = { ...REFUGE }
  run(sim, STEP)
}

describe('a possessed player', () => {
  it('rides the lift with the body it steers and never leaves it in the shaft', () => {
    const { sim, host, others: [prey] } = possess(2)
    run(sim, POSSESSION.wakeSeconds + STEP)
    prey.body = { floor: 3, x: LIFT.x, z: LIFT.z - 6 }
    sim.possession.body = { floor: 0, ...LIFT }
    sim.possession.stun(true)
    sim.lift.send(3)
    run(sim, 12, () => sim.lift.view().floor === 3 && sim.lift.view().stops.length === 0)
    expect(sim.possession.body.floor).toBe(3)
    expect(host.body.floor).toBe(3)
  })

  it('wakes away from the others and gives them a head start', () => {
    for (const seed of seeds) {
      const { sim, host, others } = possess(3, seed)
      expect(host.taken).toBe('possessed')
      for (const { body } of others) expect(body.floor !== host.body.floor || Math.hypot(body.x - host.body.x, body.z - host.body.z) > 9).toBe(true)
      const before = { ...sim.possession.body }
      expect(acts(run(sim, POSSESSION.wakeSeconds - 0.2))).toEqual(['waking'])
      expect(sim.possession.body).toEqual(before)
      expect(acts(run(sim, 0.4))).toEqual(['hunt'])
    }
  })

  it('is steered by the server alone', () => {
    const { sim, host } = possess(2)
    carry(host, ['bottle', 'laptop', 'cava'])
    run(sim, POSSESSION.wakeSeconds + 1)
    const { body, yaw } = sim.possession
    expect(sim.applyInput('p0', { ...body, x: body.x + 0.1, yaw: 3, pitch: 1, crouched: true, height: 0, light: true })).toBeNull()
    expect(host).toMatchObject({ body, yaw, crouched: false })
    const actions: Action[] = [{ type: 'throw', yaw: 0, pitch: 0 }, { type: 'cava', yaw: 0 }, { type: 'place', yaw: 0 }, { type: 'exit' }, { type: 'gate' }, { type: 'shout', call: 'help' }, { type: 'emote', emote: 'ski' }, { type: 'hold', kind: 'machine' }, { type: 'locker', id: 0 }, { type: 'rise' }]
    for (const action of actions) sim.act('p0', action)
    expect(host.bag).toEqual(['bottle', 'laptop', 'cava'])
    expect(host.deliveries).toEqual([0])
    expect(host).toMatchObject({ status: 'active', hold: null, taken: 'possessed' })
    expect(sim.drain()).toEqual([])
    expect(sim.snapshot('p1').players[0].light).toBe(false)
  })

  it('cannot be hurt by traps or other monsters, and keeps the bag', () => {
    const { sim, host, others } = possess(2)
    carry(host, ['bottle', 'can'])
    hideAway(sim, others)
    run(sim, POSSESSION.wakeSeconds)
    sim.traps.lay(host.body, 0, 'snare')
    sim.traps.lay(host.body, 0, 'gas')
    sim.monster.place(host.body, false)
    run(sim, 3)
    expect(host).toMatchObject({ status: 'active', held: false, drugged: 0, bag: ['bottle', 'can'] })
    expect(sim.standing()).not.toContain(host)
  })

  it('runs down whoever it sees and leaves them to be helped', () => {
    for (const seed of seeds) {
      const { sim, others } = possess(3, seed)
      run(sim, POSSESSION.wakeSeconds - 0.5)
      placeBefore(sim, others[0], 5)
      const events = run(sim, 12, () => others.some(({ status }) => status === 'downed'))
      expect(events).toContainEqual(expect.objectContaining({ type: 'caught', by: 'possessed', fatal: false }))
      expect(others.find(({ status }) => status === 'downed')!.bleed).toBeGreaterThan(20)
      expect(acts(events)).toContain('hunt')
      expect(sim.possession.isActive).toBe(true)
    }
  })

  it('ends with time, confused, sheltered and out in the open', () => {
    const { sim, host, others } = possess(2)
    hideAway(sim, others)
    let left = Infinity
    const events = run(sim, 70, () => {
      const view = sim.possession.view()
      if (view) expect(view.left).toBeLessThanOrEqual(left)
      left = view?.left ?? left
      return !view
    })
    expect(acts(events).at(-1)).toBe('over')
    expect(events).toContainEqual(expect.objectContaining({ type: 'possession', act: 'over', player: 'p0' }))
    expect(events.filter((event) => event.type === 'possession' && event.act !== 'over').every((event) => event.type === 'possession' && event.player === null)).toBe(true)
    expect(host.taken).toBeNull()
    expect(host.sheltered).toBeGreaterThan(0)
    expect(host.concussed).toBeGreaterThan(0)
    expect(sim.possession.isSurvived).toBe(true)
    expect(sim.snapshot().possession).toBeNull()
  })

  it('ends without losing the night when everybody else is down', () => {
    const { sim, host, others } = possess(3)
    run(sim, POSSESSION.wakeSeconds)
    for (const player of others) sim.capture(player)
    run(sim, 0.2)
    expect(sim.phase).toBe('playing')
    expect(host).toMatchObject({ taken: null, status: 'active' })
    expect(sim.possession.isSurvived).toBe(false)
  })

  it.each([
    ['disconnects', (sim: Simulation) => sim.disconnect('p0')],
    ['leaves for good', (sim: Simulation) => sim.removePlayer('p0')],
  ])('lets go when the player %s', (_, go) => {
    const { sim } = possess(3)
    run(sim, POSSESSION.wakeSeconds + 1)
    go(sim)
    run(sim, 0.1)
    expect(sim.possession.isActive).toBe(false)
    expect(sim.phase).toBe('playing')
    sim.reconnect('p0')
    expect(sim.players.get('p0')?.taken ?? null).toBeNull()
  })

  it('goes on when another player leaves, returns or joins', () => {
    const { sim, others } = possess(3)
    run(sim, POSSESSION.wakeSeconds + 1)
    sim.disconnect(others[0].id)
    run(sim, 0.5)
    sim.reconnect(others[0].id)
    sim.addPlayer('late', 'Late')
    run(sim, 0.5)
    expect(sim.possession.isActive).toBe(true)
    expect(sim.players.get('late')!.status).toBe('waiting')
  })

  it('is forgotten when the night starts again', () => {
    const { sim, host } = possess(2)
    sim.startNight(4)
    expect(sim.possession.isActive).toBe(false)
    expect(host.taken).toBeNull()
  })
})

describe('struggling', () => {
  const travelled = (seed: number, struggles: boolean) => {
    const { sim, others } = possess(2, seed)
    hideAway(sim, others)
    run(sim, POSSESSION.wakeSeconds)
    let distance = 0
    run(sim, 6, () => {
      if (struggles) sim.act('p0', { type: 'struggle' })
      distance += sim.possession.speed * STEP
      return false
    })
    return distance
  }

  it('slows the body down but never stops it', () => {
    const share = seeds.map((seed) => travelled(seed, true) / travelled(seed, false))
    for (const each of share) expect(each).toBeGreaterThan(0.2)
    expect(share.reduce((sum, each) => sum + each, 0) / share.length).toBeLessThan(0.75)
  })

  it('is nobody else’s to do, and a valid message', () => {
    const { sim } = possess(2)
    run(sim, POSSESSION.wakeSeconds + 0.2)
    sim.act('p1', { type: 'struggle' })
    expect(sim.possession.view()!.grip).toBe(0)
    sim.act('p0', { type: 'struggle' })
    expect(sim.possession.view()!.grip).toBeGreaterThan(0)
    expect(parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'struggle' } }))).not.toBeNull()
    expect(parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'struggle', player: 'p1' } }))).toBeNull()
  })
})

describe('getting away', () => {
  it.each([['bottle', false], ['cava', true]] as const)('a %s stops it for a while', (kind, isCava) => {
    const { sim, others: [thrower] } = possess(2)
    run(sim, POSSESSION.wakeSeconds + 0.1)
    placeBefore(sim, thrower, 3.5)
    carry(thrower, [kind])
    const { body } = sim.possession
    sim.act(thrower.id, { type: isCava ? 'cava' : 'throw', yaw: Math.atan2(body.x - thrower.body.x, body.z - thrower.body.z), pitch: 0 })
    run(sim, 0.5, () => sim.possession.view()!.state === 'stunned')
    expect(sim.possession.view()!.state).toBe('stunned')
    const before = { ...sim.possession.body }
    run(sim, POSSESSION.stunSeconds - 0.3)
    expect(sim.possession.body).toEqual(before)
    expect(thrower.status).toBe('active')
  })

  it('a locker works unless it saw the player go in', () => {
    const survivedIn = (isSeen: boolean) => {
      const { sim, others: [player] } = possess(2)
      run(sim, POSSESSION.wakeSeconds + 0.1)
      const near = lockers.filter(({ floor }) => floor === sim.possession.body.floor).sort((a, b) => Math.hypot(a.x - sim.possession.body.x, a.z - sim.possession.body.z) - Math.hypot(b.x - sim.possession.body.x, b.z - sim.possession.body.z))
      const locker = isSeen ? near[0] : near.at(-1)!
      player.body = inFrontOf(locker)
      if (isSeen) {
        const at = findPath(player.body, sim.possession.body)!.find((node) => node.floor === player.body.floor && Math.hypot(node.x - player.body.x, node.z - player.body.z) > 3)!
        Object.assign(sim.possession, { body: { ...at }, yaw: Math.atan2(player.body.x - at.x, player.body.z - at.z) })
        run(sim, 0.1)
      }
      sim.act(player.id, { type: 'locker', id: locker.id })
      expect(player.status).toBe('hidden')
      run(sim, isSeen ? 8 : 40, () => player.status === 'downed')
      return player.status
    }
    expect(survivedIn(false)).toBe('hidden')
    expect(survivedIn(true)).toBe('downed')
  })

  it('leaves sheltered players and Bliss alone', () => {
    const { sim, others: [sheltered] } = possess(2)
    run(sim, POSSESSION.wakeSeconds)
    run(sim, 6, () => {
      sheltered.sheltered = 5
      placeBefore(sim, sheltered, 0.5)
      return false
    })
    expect(sheltered.status).toBe('active')
    hideAway(sim, [sheltered])
    run(sim, 10)
    expect(sheltered.body).toEqual(REFUGE)
    expect(sheltered.status).toBe('active')
  })

  it('works on another floor too', () => {
    const { sim, others: [player] } = possess(2)
    run(sim, POSSESSION.wakeSeconds)
    const room = [...lockers].reverse().find(({ floor }) => Math.abs(floor - sim.possession.body.floor) === 1)!
    player.body = inFrontOf(room)
    run(sim, 50, () => sim.possession.body.floor === room.floor || !sim.possession.isActive)
    expect(sim.possession.body.floor).toBe(room.floor)
  })
})

describe('alone', () => {
  it('is hunted by a body of its own for half as long, and can answer', () => {
    const { sim, host } = possess(1)
    expect(host.taken).toBeNull()
    expect(host.sheltered).toBeGreaterThan(0)
    expect(sim.possession.view()).toMatchObject({ name: 'Omdi', left: POSSESSION.secondsAlone, look: host.look })
    expect(sim.standing()).toEqual([host])
    host.body = { ...REFUGE }
    run(sim, POSSESSION.secondsAlone + POSSESSION.wakeSeconds + 0.5)
    expect(sim.possession.isActive).toBe(false)
    expect(sim.possession.isSurvived).toBe(true)
  })
})

describe('the name it wears', () => {
  it('is the player’s with a slip, the same for everybody the whole time', () => {
    const { sim } = possess(3)
    const names = new Set<string>()
    run(sim, 20, () => {
      for (const id of sim.players.keys()) names.add(sim.snapshot(id).possession?.name ?? 'over')
      return !sim.possession.isActive
    })
    expect([...names].filter((name) => name !== 'over')).toEqual(['Omdi'])
    expect(sim.snapshot().players[0].name).toBe('Omid')
  })
})

describe('the other monsters', () => {
  it('leave the building to it and come back afterwards', () => {
    const { sim, others } = possess(2)
    sim.monster.place(DOORSTEP, false)
    hideAway(sim, others)
    run(sim, 20)
    expect(sim.monster.state).toBe('absent')
    expect(sim.invigilator.state).toBe('absent')
    sim.possession.end()
    run(sim, 0.5)
    expect(sim.monster.state).not.toBe('absent')
  })
})

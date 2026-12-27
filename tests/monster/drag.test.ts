import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { CONCUSSED_SECONDS, DRAG, type ItemKind, SHELTER_SECONDS } from '../../shared/game/rules.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { carry } from '../support/bot.ts'

const STEP = 0.05
const SEEDS = 40
const BAG: ItemKind[] = ['bottle', 'can', 'drink']

function run(sim: Simulation, seconds: number, isDone: (events: GameEvent[]) => boolean = () => false) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds; time += STEP) {
    sim.update(STEP)
    const fresh = sim.drain()
    events.push(...fresh)
    if (isDone(fresh)) break
  }
  return events
}

const has = (events: GameEvent[], type: GameEvent['type']) => events.some((event) => event.type === type)

function playing(seed: number, names: string[], night = 1) {
  const sim = new Simulation(seed)
  for (const name of names) sim.addPlayer(name, name)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  sim.drain()
  return { sim, ada: sim.players.get(names[0])! }
}

function attack(sim: Simulation, ada: { body: Simulation['monster']['body'] }) {
  sim.monster.place({ ...ada.body, x: ada.body.x + 2 }, false)
  sim.monster.alert(ada as never)
  return run(sim, 8, (events) => has(events, 'caught') || has(events, 'dragged'))
}

function dragged(names = ['ada']) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const { sim, ada } = playing(seed, names)
    for (const [index, name] of names.slice(1).entries()) sim.players.get(name)!.body = { floor: 2, x: ada.body.x + index, z: ada.body.z }
    carry(ada, BAG)
    if (has(attack(sim, ada), 'dragged')) return { sim, ada, from: { ...ada.body } }
  }
  throw new Error('nobody was dragged')
}

describe('being dragged away', () => {
  it('happens to some of the caught and not to the others', () => {
    let taken = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { sim, ada } = playing(seed, ['ada'])
      if (has(attack(sim, ada), 'dragged')) taken++
      else expect(ada.status).toBe('downed')
    }
    expect(taken).toBeGreaterThan(SEEDS * DRAG.chance * 0.4)
    expect(taken).toBeLessThan(SEEDS * DRAG.chance * 1.8)
  })

  it('hauls the player along the floor behind him without letting them walk or act', () => {
    const { sim, ada, from } = dragged()
    let furthest = 0
    for (let time = 0; time < DRAG.seconds - 0.5; time += STEP) {
      sim.applyInput('ada', { ...ada.body, x: ada.body.x + 0.2, yaw: 0, pitch: 0, crouched: false, height: 0, light: true })
      sim.act('ada', { type: 'throw', yaw: 0, pitch: 0 })
      sim.act('ada', { type: 'drink' })
      run(sim, STEP)
      expect(ada.taken).toBe('dragged')
      expect(distance(ada.body, sim.monster.body)).toBeLessThan(DRAG.reach * 1.6)
      furthest = Math.max(furthest, distance(ada.body, from))
    }
    expect(furthest).toBeGreaterThan(5)
    expect(ada.bag).toEqual(BAG)
  })

  it('ends with the player alive elsewhere, concussed, sheltered and able to move', () => {
    const { sim, ada, from } = dragged()
    const events = run(sim, DRAG.seconds + DRAG.blackSeconds + 1, (fresh) => has(fresh, 'woke'))
    expect(has(events, 'struck')).toBe(true)
    expect(has(events, 'woke')).toBe(true)
    expect(ada).toMatchObject({ status: 'active', taken: null, bag: BAG })
    expect(ada.concussed).toBeGreaterThan(CONCUSSED_SECONDS - 1)
    expect(ada.sheltered).toBeGreaterThan(SHELTER_SECONDS - 1)
    expect(isWalkable(ada.body)).toBe(true)
    expect(ada.body.floor !== from.floor || distance(ada.body, from) > 5).toBe(true)
    const before = { ...ada.body }
    const step = [0, 1, 2, 3].map((quarter) => sim.world.move(before, Math.sin(quarter * 1.57) * 0.1, Math.cos(quarter * 1.57) * 0.1, 0.25)).find((body) => distance(body, before) > 0.09)!
    run(sim, 0.2)
    expect(sim.applyInput('ada', { ...step, yaw: 0, pitch: 0, crouched: false, height: 0, light: true })).toBeNull()
    expect(distance(ada.body, before)).toBeGreaterThan(0.05)
    run(sim, CONCUSSED_SECONDS + 1)
    expect(ada.concussed).toBe(0)
  })

  it('never loses the night for a lone player', () => {
    const { sim } = dragged()
    for (let time = 0; time < DRAG.seconds + DRAG.blackSeconds + 1; time += STEP) {
      run(sim, STEP)
      expect(sim.phase).toBe('playing')
    }
    expect(sim.mercy).toBe(false)
  })

  it('does not let the stench take the one who is dragged', () => {
    const { sim, ada } = dragged()
    ada.stench = 1
    run(sim, 1)
    expect(ada).toMatchObject({ status: 'active', taken: 'dragged', bag: BAG })
  })

  it('goes on while everyone else lies down', () => {
    const { sim } = dragged(['ada', 'bo'])
    sim.capture(sim.players.get('bo')!)
    expect(sim.phase).toBe('playing')
  })

  it('stops at once when a bottle hits him', () => {
    const { sim, ada } = dragged(['ada', 'bo'])
    const bo = sim.players.get('bo')!
    bo.body = { ...sim.monster.body }
    carry(bo, ['bottle'])
    sim.act('bo', { type: 'throw', yaw: 0, pitch: 0 })
    run(sim, 1, () => ada.taken === null)
    expect(ada).toMatchObject({ status: 'active', taken: null, concussed: 0, bag: BAG })
    expect(ada.sheltered).toBeGreaterThan(0)
    expect(sim.monster.state).toBe('stunned')
  })

  it('leaves him free when the player disconnects', () => {
    const { sim, ada } = dragged(['ada', 'bo'])
    sim.disconnect('ada')
    run(sim, 1)
    expect(ada.taken).toBeNull()
    expect(sim.monster.state).not.toBe('drag')
  })

  it('spares the concussed and the nights with a fight', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { sim, ada } = playing(seed, ['ada'])
      ada.concussed = CONCUSSED_SECONDS
      expect(sim.abduction.begin(ada)).toBe(false)
      const last = playing(seed, ['ada'], SURGEON_NIGHT)
      expect(last.sim.abduction.begin(last.ada)).toBe(false)
    }
  })
})

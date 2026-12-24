import { describe, expect, it } from 'vitest'
import { NIGHT_SECONDS, TOUCH, isBottle } from '../shared/rules.ts'
import { Simulation } from '../shared/simulation.ts'
import { type TouchEvent, type TouchKind, Touches, outcomes, touchables } from '../shared/touch.ts'
import { touchCues } from '../src/game/touchCues.ts'
import { strings } from '../src/locales/strings.ts'

const START_SEEDS = [3, 7, 21]

function startAt(kind: TouchKind) {
  const sim = new Simulation(7)
  const player = sim.addPlayer('a', 'Ada')!
  sim.startNight(1)
  sim.mercy = true
  const touchable = touchables.find((other) => other.kind === kind)!
  const stand = () => (player.body = { floor: touchable.floor, x: touchable.x + Math.sin(touchable.yaw) * 0.8, z: touchable.z + Math.cos(touchable.yaw) * 0.8 })
  stand()
  sim.drain()
  const touch = () => {
    stand()
    sim.act('a', { type: 'touch', id: touchable.id })
    return touchesIn(sim)
  }
  return { sim, player, touchable, touch }
}

const touchesIn = (sim: Simulation) => sim.drain().filter((event): event is TouchEvent => event.type === 'touch')
const bottlesIn = (sim: Simulation) => sim.items.filter(({ kind }) => isBottle(kind)).length + [...sim.players.values()].reduce((sum, { bag }) => sum + bag.filter(isBottle).length, 0)

describe('touching the building', () => {
  it('answers once until the thing has calmed down', () => {
    const { sim, touch } = startAt('tap')
    expect(touch()).toMatchObject([{ player: 'a' }])
    expect(touch()).toEqual([])
    sim.time += 10
    expect(touch()).toHaveLength(1)
  })

  it('does not reach across the room', () => {
    const { sim, player, touchable } = startAt('bin')
    player.body = { ...player.body, x: touchable.x + 4 }
    sim.act('a', { type: 'touch', id: touchable.id })
    expect(touchesIn(sim)).toEqual([])
  })

  it('leaves printers and screens dead without power', () => {
    for (const kind of ['printer', 'monitor'] as const) {
      const { sim, touch } = startAt(kind)
      sim.powered = false
      expect(touch()).toEqual([])
    }
  })

  it('shows every outcome of a thing before it starts over', () => {
    for (const kind of new Set(touchables.map((touchable) => touchable.kind))) {
      const own = Object.entries(outcomes).filter(([, outcome]) => outcome.kind === kind)
      if (own.some(([, outcome]) => 'isFinal' in outcome)) continue
      const { sim, touch } = startAt(kind)
      const seen = new Set<string>()
      for (let turn = 0; turn < own.reduce((sum, [, { weight }]) => sum + weight, 0); turn++) {
        for (const { outcome } of touch()) seen.add(outcome)
        sim.time += 60
      }
      expect([...seen].sort()).toEqual(own.map(([name]) => name).sort())
    }
  })

  it('moves a bottle from far away instead of making a new one, and only a few each night', () => {
    const { sim, touch } = startAt('bin')
    const bottles = bottlesIn(sim)
    let found = 0
    for (let turn = 0; turn < 60; turn++) {
      const [event] = touch()
      if (event?.outcome === 'bottleFound') found++
      sim.time += 60
    }
    expect(found).toBe(TOUCH.findsPerNight)
    expect(bottlesIn(sim)).toBe(bottles)
  })

  it('rinses off some of the smell with clean water', () => {
    const { sim, player, touch } = startAt('tap')
    for (let turn = 0; turn < 12; turn++) {
      sim.time += 60
      player.stench = 0.9
      if (touch()[0]?.outcome === 'clearWater') return expect(player.stench).toBeCloseTo(0.9 - TOUCH.washes)
    }
    throw new Error('no clean water')
  })

  it('stuns him once with an extinguisher when he is close', () => {
    const { sim, player, touch } = startAt('extinguisher')
    sim.monster.arrive()
    sim.monster.body = { ...player.body, x: player.body.x + 0.6 }
    expect(touch()).toMatchObject([{ outcome: 'powder' }])
    expect(sim.monster.state).toBe('stunned')
    sim.time += 500
    expect(touch()).toEqual([])
  })
})

describe('the building on its own', () => {
  it('stirs near a player now and then, differently each game', () => {
    const nights = START_SEEDS.map((seed) => {
      const { sim, player: { body }, touchable } = startAt('monitor')
      const touches = new Touches(sim)
      touches.reset(seed)
      for (let second = 0; second < NIGHT_SECONDS; second++) {
        sim.time++
        touches.update(1)
      }
      const stirred = touchesIn(sim)
      expect(stirred.length).toBeGreaterThanOrEqual(3)
      for (const event of stirred) {
        expect(event).toMatchObject({ player: null, floor: touchable.floor })
        expect('isSpontaneous' in outcomes[event.outcome]).toBe(true)
        expect(Math.hypot(event.x - body.x, event.z - body.z)).toBeLessThan(TOUCH.restlessTo)
      }
      return stirred.map(({ touch, outcome }) => `${touch}${outcome}`).join()
    })
    expect(new Set(nights).size).toBe(START_SEEDS.length)
  })
})

describe('what a touch says and sounds like', () => {
  it('has a sound for every outcome and only texts for outcomes that exist', () => {
    expect(Object.keys(touchCues).sort()).toEqual(Object.keys(outcomes).sort())
    for (const name of Object.keys(strings.touches)) expect(outcomes).toHaveProperty(name)
  })
})

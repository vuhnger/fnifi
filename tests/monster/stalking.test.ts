import { describe, expect, it } from 'vitest'
import { bearing, distance } from '../../shared/common/math.ts'
import { EYE_STANDING, STALK } from '../../shared/game/rules.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { Monster } from '../../shared/monster/monster.ts'
import { LOBBY } from '../support/places.ts'

const STEP = 0.05
const seeds = Array.from({ length: 16 }, (_, seed) => seed + 1)

function start(seed: number, night = 1) {
  const sim = new Simulation(seed)
  const ada = sim.addPlayer('ada', 'Ada')!
  sim.startNight(night)
  sim.mercy = true
  ada.body = { ...LOBBY }
  sim.monster.place({ ...LOBBY, x: LOBBY.x - 12 }, false)
  const lookAway = () => (ada.yaw = bearing(ada.body, sim.monster.body) + Math.PI)
  const lookAt = () => (ada.yaw = bearing(ada.body, sim.monster.body))
  const events: GameEvent[] = []
  const run = (seconds: number, look: () => void, until: () => boolean = () => false) => {
    for (let time = 0; time < seconds && !until(); time += STEP) {
      look()
      sim.update(STEP)
      events.push(...sim.drain())
    }
  }
  return { sim, ada, events, run, lookAway, lookAt }
}

function stalked(seed: number) {
  const scene = start(seed)
  const { sim, ada, run, lookAway } = scene
  sim.monster.update = () => undefined
  run(STALK.firstSeconds[1] + 5, lookAway, () => sim.monster.state === 'stalk')
  sim.monster.update = Monster.prototype.update
  ada.battery = 1
  return scene
}

describe('stalking', () => {
  it('starts on foot behind a player who does not see him, on every seed', () => {
    for (const seed of seeds) {
      const { sim } = stalked(seed)
      expect(sim.monster.state, `seed ${seed}`).toBe('stalk')
      expect(sim.monster.riding).toBe(false)
    }
  })

  it('creeps closer and attacks a player who never looks', () => {
    const { sim, events, run, lookAway } = stalked(1)
    run(STALK.seconds, lookAway, () => sim.monster.state !== 'stalk')
    expect(sim.monster.state).toBe('chase')
    expect(events).toContainEqual({ type: 'chase', player: 'ada' })
  })

  it('never attacks through a wall', () => {
    const { sim, ada, run, lookAway } = stalked(1)
    sim.world.shutters = [{ floor: LOBBY.floor, x1: LOBBY.x - 0.5, z1: LOBBY.z - 9, x2: LOBBY.x - 0.5, z2: LOBBY.z + 9 }]
    ada.body = { ...LOBBY }
    sim.monster.body = { ...LOBBY, x: LOBBY.x - 1.2 }
    run(STEP, lookAway)
    expect(sim.monster.state).toBe('stalk')
  })

  it('bolts or vanishes when the player looks, and is out of sight soon after', () => {
    const acts = new Set<string>()
    for (const seed of seeds) {
      const { sim, ada, events, run, lookAway, lookAt } = stalked(seed)
      run(20, lookAway, () => sim.world.clear(ada.body.floor, ada.body, sim.monster.body, EYE_STANDING))
      run(2, lookAt, () => events.some(({ type }) => type === 'stalker'))
      const event = events.find((other) => other.type === 'stalker')
      expect(event, `seed ${seed}`).toBeDefined()
      if (event?.type === 'stalker') acts.add(event.act)
      const from = { ...sim.monster.body }
      let fastest = 0
      run(STALK.boltSeconds + 0.5, () => void (fastest = Math.max(fastest, sim.monster.speed)), () => sim.monster.state !== 'bolt')
      if (event?.type === 'stalker' && event.act === 'bolted' && distance(from, sim.monster.body) > 2) expect(fastest).toBeGreaterThan(STALK.bolt * 0.8)
      expect(['idle', 'patrol', 'retreat']).toContain(sim.monster.state)
      expect(isWalkable(sim.monster.body)).toBe(true)
      expect(ada.status).toBe('active')
    }
    expect(acts).toEqual(new Set(['bolted', 'vanished']))
  })

  it('never lasts longer than it may, whatever happens to the player', () => {
    const changes: ((scene: ReturnType<typeof stalked>) => void)[] = [
      ({ ada }) => void Object.assign(ada, { status: 'downed', bleed: 600 }),
      ({ ada }) => void (ada.body = { floor: 3, x: 104, z: 15 }),
      ({ ada }) => void (ada.sheltered = 60),
      ({ sim }) => sim.removePlayer('ada'),
      ({ sim }) => sim.disconnect('ada'),
      ({ sim }) => sim.setPower(false),
      ({ sim }) => sim.monster.stun(),
      ({ sim }) => sim.monster.vanish(),
      ({ sim }) => sim.monster.lure({ ...LOBBY }),
      ({ sim }) => sim.lockDoors(sim.world.doorOpen.map((_, id) => id).slice(0, 40), true),
    ]
    for (const [index, change] of changes.entries()) {
      const scene = stalked(2)
      scene.sim.addPlayer('bo', 'Bo')!.status = 'active'
      change(scene)
      scene.run(STALK.seconds + STALK.boltSeconds + 1, () => undefined, () => !['stalk', 'bolt'].includes(scene.sim.monster.state))
      expect(['stalk', 'bolt'], `change ${index}`).not.toContain(scene.sim.monster.state)
    }
  })

  it('is broken by a noise elsewhere, but not by the steps he follows', () => {
    const { sim, ada } = stalked(3)
    sim.noise(ada.body, 11)
    expect(sim.monster.state).toBe('stalk')
    sim.noise({ ...ada.body, x: ada.body.x + 8 }, 60)
    expect(sim.monster.state).toBe('investigate')
  })

  it('stays away from the nights of the Surgeon', () => {
    const { sim, run, lookAway } = start(1, SURGEON_NIGHT)
    run(20, lookAway, () => sim.monster.state === 'stalk')
    expect(sim.monster.state).not.toBe('stalk')
  })
})

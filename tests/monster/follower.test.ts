import { describe, expect, it } from 'vitest'
import { bearing } from '../../shared/common/math.ts'
import { hasDanger } from '../../shared/game/nights.ts'
import { FOLLOWER, NIGHT_SECONDS, SPEED } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import { doors } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { REPLICA_FLOOR } from '../../shared/map/terminals.ts'
import { UNDERGROUND } from '../../shared/map/underground.ts'
import { ARRIVAL } from '../../shared/map/universe.ts'
import { type Body, gap } from '../../shared/map/world.ts'
import { LIFT, liftDoorOn } from '../../shared/objects/lift.ts'
import { getStepOut } from '../../shared/player/hiding.ts'
import { tick } from '../support/bot.ts'
import { bottleNights, findFirstNight, nights } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { enter } from '../support/visitor.ts'

const NIGHT = findFirstNight('follower')
const HALL: Body = { floor: 0, x: 60, z: 17 }
const FAR_END: Body = { floor: 0, x: 20, z: 17 }
const LIBRARY_DOOR = doors.find(({ id }) => id === 14)!
const LAST_STEP = FOLLOWER.creepSeconds.together

function haunting(size = 2, victimBody: Body = HALL, seed = 1) {
  const { sim } = createTeam(size, seed, NIGHT)
  sim.monster.arrive = () => undefined
  sim.monster.reset()
  sim.guardRobot.update = () => undefined
  sim.drone.update = () => undefined
  sim.objectives.update = () => undefined
  const [victim, ...friends] = sim.standing()
  victim.body = { ...victimBody }
  victim.yaw = Math.PI / 2
  victim.light = false
  for (const friend of friends) Object.assign(friend, { body: { ...FAR_END }, yaw: -Math.PI / 2, light: false })
  return { sim, victim, friends, follower: sim.follower }
}

function begin(sim: Simulation, victim: Player) {
  for (const player of sim.players.values()) if (player !== victim) player.seat = { yaw: 0, stand: { ...player.body } }
  for (let time = 0; time < 400 && !sim.follower.victim; time += 0.25) sim.follower.update(0.25)
  for (const player of sim.players.values()) player.seat = null
  expect(sim.follower.victim).toBe(victim)
}

function followed(size = 2, body: Body = HALL) {
  const scene = haunting(size, body)
  begin(scene.sim, scene.victim)
  scene.follower.body = { ...scene.victim.body, x: scene.victim.body.x - 10 }
  return scene
}

function shine(friend: Player, from: Body, at: Body) {
  Object.assign(friend, { body: { ...from }, yaw: bearing(from, at), light: true, battery: 1 })
}

const run = (sim: Simulation, victim: Player, speed: number) => () => {
  victim.body = sim.world.move(victim.body, speed / 20, 0, 0.3)
}

describe('the follower', () => {
  it.each(nights)('comes on night %i only if the plan says so', (night) => {
    const { sim } = createTeam(2, 1, night)
    if (!bottleNights.includes(night)) expect(hasDanger(night, 'follower')).toBe(false)
    sim.elapsed = 1
    for (let time = 0; time < 400 && !sim.follower.victim; time += 0.5) sim.follower.update(0.5)
    expect(sim.follower.victim !== null).toBe(hasDanger(night, 'follower'))
  })

  it.each(teamSizes)('chooses one of %i and hides from that one alone', (size) => {
    const { sim, victim, friends, follower } = haunting(size)
    begin(sim, victim)
    const { nearest, path } = FOLLOWER.start
    expect(gap(follower.body, victim.body)).toBeGreaterThanOrEqual(nearest)
    expect(gap(follower.body, victim.body)).toBeLessThan(path)
    expect(sim.snapshot(victim.id)).toMatchObject({ follower: null })
    for (const { id } of friends) expect(sim.snapshot(id)).toMatchObject({ follower: { state: 'follow', target: victim.id }, chill: 0 })
  })

  it('never puts its place in an event or in the message of its victim', () => {
    const { sim, victim } = followed(3)
    sim.drain()
    const seen = new Set<string>()
    tick(sim, LAST_STEP - 5, () => {
      expect(sim.snapshot(victim.id).follower).toBeNull()
      for (const { type } of sim.drain()) seen.add(type)
    })
    expect([...seen].filter((type) => type.includes('follow'))).toEqual([])
  })

  it('comes closer the longer it follows, and gives a colder hint', () => {
    const { sim, victim, follower } = followed()
    tick(sim, 8)
    const [far, mild] = [gap(follower.body, victim.body), sim.snapshot(victim.id).chill]
    tick(sim, LAST_STEP - 10)
    expect(gap(follower.body, victim.body)).toBeLessThan(far / 2)
    expect(sim.snapshot(victim.id).chill).toBeGreaterThan(mild)
  })

  it('takes someone who stands still, and a teammate can help them up', () => {
    const { sim, victim, friends: [friend], follower } = followed()
    sim.drain()
    tick(sim, LAST_STEP + 6, () => expect(follower.view(victim.id)).toBeNull())
    expect(victim.status).toBe('downed')
    expect(sim.drain().filter(({ type }) => type === 'caught')).toMatchObject([{ player: victim.id, by: 'follower' }])
    expect(follower.victim).toBeNull()
    friend.body = { ...victim.body, x: victim.body.x + 0.8 }
    sim.act(friend.id, { type: 'hold', kind: 'revive', player: victim.id })
    tick(sim, 8)
    expect(victim.status).toBe('active')
  })

  it.each([[SPEED.walk, 'downed'], [SPEED.sprint, 'active']] as const)('ends at %f metres per second with the victim %s', (speed, status) => {
    const { sim, victim, follower } = followed(2, { ...HALL, x: 30 })
    tick(sim, LAST_STEP + 6, () => follower.state === 'reach' && run(sim, victim, speed)())
    expect(victim.status).toBe(status)
  })

  it('loses someone who runs, but not someone who walks', () => {
    for (const [speed, isLost] of [[SPEED.walk, false], [SPEED.sprint, true]] as const) {
      const { sim, victim, follower } = followed(2, { ...HALL, x: 30 })
      tick(sim, 11, run(sim, victim, speed))
      expect(follower.victim === null).toBe(isLost)
    }
  })

  it('does not open doors, so a closed one ends it whoever closes it', () => {
    const { sim, victim, friends: [friend], follower } = followed()
    for (const door of doors) sim.world.doorOpen[door.id] = door === LIBRARY_DOOR
    victim.body = { floor: 0, x: LIBRARY_DOOR.x, z: LIBRARY_DOOR.z - 3 }
    Object.assign(follower, { body: { floor: 0, x: LIBRARY_DOOR.x, z: LIBRARY_DOOR.z + 5 } })
    tick(sim, 1)
    expect(follower.victim).toBe(victim)
    friend.body = { floor: 0, x: LIBRARY_DOOR.x + 1.2, z: LIBRARY_DOOR.z + 0.8 }
    sim.act(friend.id, { type: 'door', id: LIBRARY_DOOR.id })
    tick(sim, 1)
    expect(sim.world.doorOpen[LIBRARY_DOOR.id]).toBe(false)
    expect(follower.victim).toBeNull()
    tick(sim, FOLLOWER.leaveSeconds)
    expect(follower.state).toBe('absent')
    expect(sim.world.doorOpen[LIBRARY_DOOR.id]).toBe(false)
  })

  it('stops in the light of a teammate and gives up after a while', () => {
    const { sim, victim, friends: [friend], follower } = followed()
    tick(sim, 2)
    const place = { ...follower.body }
    const from = { ...place, x: place.x - 7 }
    tick(sim, FOLLOWER.light.seconds - 0.5, () => shine(friend, from, follower.body))
    expect(follower.state).toBe('lit')
    expect(gap(place, follower.body)).toBeLessThan(0.3)
    expect(follower.victim).toBe(victim)
    tick(sim, 0.7, () => shine(friend, from, follower.body))
    expect(follower.victim).toBeNull()
  })

  it('is saved from its grip by the light, but not by the light of its victim', () => {
    const { sim, victim, friends: [friend], follower } = followed()
    tick(sim, LAST_STEP + 8, () => {
      victim.light = true
      victim.yaw = bearing(victim.body, follower.body)
      if (follower.state === 'reach' || follower.state === 'lit') shine(friend, { ...follower.body, z: follower.body.z - 2 }, follower.body)
    })
    expect(victim.status).toBe('active')
    const alone = followed()
    tick(alone.sim, LAST_STEP + 8, () => {
      alone.victim.light = true
      alone.victim.yaw = bearing(alone.victim.body, alone.follower.body)
    })
    expect(alone.victim.status).toBe('downed')
  })

  it('gives up when a bottle hits it', () => {
    const { sim, victim, friends: [friend], follower } = followed()
    tick(sim, 3)
    friend.body = { ...follower.body, x: follower.body.x - 5 }
    friend.bag = ['bottle']
    friend.deliveries = [0]
    expect(follower.victim).toBe(victim)
    sim.act(friend.id, { type: 'throw', yaw: bearing(friend.body, follower.body), pitch: 0 })
    tick(sim, 1)
    expect(follower.victim).toBeNull()
  })

  it('backs away without passing anyone', () => {
    for (const seed of [2, 3, 5]) {
      const { sim, victim, friends: [friend], follower } = haunting(2, HALL, seed)
      begin(sim, victim)
      follower.body = { ...HALL, x: HALL.x - 7 }
      follower.yaw = Math.PI / 2
      friend.body = { ...HALL, x: HALL.x + 2 }
      follower.struck()
      const nearest = () => Math.min(...[victim, friend].map(({ body }) => (body.floor === follower.body.floor ? gap(body, follower.body) : Infinity)))
      const start = nearest()
      tick(sim, 10, () => expect(nearest()).toBeGreaterThan(start - 1.5))
    }
  })

  it('shows itself for a moment to someone alone who turns around', () => {
    const { sim, victim, follower } = followed()
    let shown = 0
    let longest = 0
    let current = 0
    tick(sim, 20, () => {
      victim.yaw = bearing(victim.body, follower.body)
      const isShown = sim.snapshot(victim.id).follower !== null
      current = isShown ? current + 0.05 : 0
      if (isShown && current <= 0.05) shown++
      longest = Math.max(longest, current)
    })
    expect(shown).toBeGreaterThanOrEqual(3)
    expect(longest).toBeLessThan(0.7)
  })

  it('stays hidden from someone who has company', () => {
    const { sim, victim, friends: [friend], follower } = followed()
    tick(sim, 20, () => {
      friend.body = { ...victim.body, z: victim.body.z + 1 }
      victim.yaw = bearing(victim.body, follower.body)
      expect(sim.snapshot(victim.id).follower).toBeNull()
    })
  })

  it('waits longer and creeps slower for someone who plays alone', () => {
    const { sim, victim } = haunting(1)
    tick(sim, FOLLOWER.firstSeconds.alone[0] - 1)
    expect(sim.follower.victim).toBeNull()
    begin(sim, victim)
    tick(sim, LAST_STEP + 6)
    expect(victim.status).toBe('active')
    tick(sim, FOLLOWER.creepSeconds.alone - LAST_STEP)
    expect(victim.status).toBe('downed')
    tick(sim, 10)
    expect(sim.phase).toBe('playing')
    expect(victim.status).toBe('active')
  })

  it('finds its victim in a locker', () => {
    const { sim, victim, follower } = followed()
    const locker = lockers.filter(({ floor }) => floor === 0).sort((a, b) => gap(getStepOut(a), follower.body) - gap(getStepOut(b), follower.body))[0]
    victim.body = getStepOut(locker)
    follower.body = { ...victim.body }
    sim.act(victim.id, { type: 'locker', id: locker.id })
    expect(victim.status).toBe('hidden')
    tick(sim, LAST_STEP + 6)
    expect(victim.status).toBe('downed')
    expect(victim.locker).toBeNull()
  })

  it('is left behind by the lift and neither rides nor holds it', () => {
    const { sim, victim, follower } = followed(2, { floor: 0, x: LIFT.x, z: LIFT.z })
    const door = liftDoorOn(0)!
    follower.body = { floor: 0, x: door.x, z: door.z }
    sim.act(victim.id, { type: 'lift', floor: 3 })
    tick(sim, 12)
    expect(victim.body.floor).toBe(3)
    expect(follower.body.floor).toBe(0)
    expect(follower.victim).toBeNull()
  })

  it.each([
    ['dies', (sim: Simulation, victim: Player) => sim.capture(victim)],
    ['disconnects', (sim: Simulation, victim: Player) => sim.disconnect(victim.id)],
    ['leaves the room', (sim: Simulation, victim: Player) => sim.removePlayer(victim.id)],
    ['goes to space', (_: Simulation, victim: Player) => void (victim.body = { ...ARRIVAL })],
    ['goes into the simulation', (sim: Simulation, victim: Player) => (enter(sim, victim), expect(victim.body.floor).toBe(REPLICA_FLOOR))],
    ['goes underground', (_: Simulation, victim: Player) => void (victim.body = { ...HALL, floor: UNDERGROUND })],
    ['is taken by the guest', (_: Simulation, victim: Player) => void (victim.taken = 'possessed')],
    ['is chased', (sim: Simulation, victim: Player) => void Object.assign(sim.monster, { state: 'chase', target: victim.id })],
    ['is sheltered', (_: Simulation, victim: Player) => void (victim.sheltered = 5)],
    ['reaches six', (sim: Simulation) => void (sim.elapsed = NIGHT_SECONDS + 1)],
    ['must fight', (sim: Simulation) => (sim.startNight(NIGHT), void (sim.deposited = sim.quota))],
  ])('gives up when its victim %s', (_, change) => {
    const { sim, victim, follower } = followed(3)
    change(sim, victim)
    tick(sim, 0.1)
    expect(follower.victim).toBeNull()
    expect(sim.snapshot(victim.id)).toMatchObject({ chill: 0 })
  })

  it('does not come back after six', () => {
    const { sim, follower } = haunting(3)
    sim.elapsed = NIGHT_SECONDS + 1
    tick(sim, 200, () => expect(follower.state).toBe('absent'))
  })

  it('chooses someone else the next time', () => {
    const { sim, victim, follower } = followed(3)
    follower.struck()
    for (let time = 0; time < 400 && !follower.victim; time += 0.25) follower.update(0.25)
    expect(follower.victim).not.toBeNull()
    expect(follower.victim).not.toBe(victim)
    expect(sim.snapshot(victim.id).follower).not.toBeNull()
  })
})

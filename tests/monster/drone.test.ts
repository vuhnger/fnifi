import { describe, expect, it } from 'vitest'
import { doors } from '../../shared/map/building.ts'
import { walkableLine } from '../../shared/map/grid.ts'
import { hasDanger } from '../../shared/game/nights.ts'
import { DRONE, NIGHT_SECONDS, SPEED } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { BLISS } from '../../shared/map/bliss.ts'
import type { Body } from '../../shared/map/world.ts'
import { carry, tick } from '../support/bot.ts'
import { findFirstNight, nights } from '../support/nights.ts'
import { createTeam } from '../support/team.ts'

const corridor = { floor: 0, x: 75, z: 15.4 } as const
const elsewhere = { floor: 1, x: 53, z: 16 } as const
const RIDE_IN = 5
const FAR_AWAY = { floor: 0, x: 20, z: 8 } as const

const listActs = (events: GameEvent[]) => events.flatMap((event) => (event.type === 'drone' ? [event.act] : []))
const listDowned = (sim: Simulation) => [...sim.players.values()].filter(({ status }) => status === 'downed')

function waiting(size = 2, night: number = findFirstNight('drone'), seed = 1) {
  const { sim } = createTeam(size, seed, night)
  const [player, ...others] = sim.standing()
  player.body = { ...corridor }
  for (const other of others) other.body = { ...elsewhere }
  sim.monster.place(FAR_AWAY, false)
  sim.elapsed = DRONE.launchSeconds[1]
  Object.assign(sim.objectives, { plan: [] })
  sim.drain()
  return { sim, player, others }
}

function hunting({ away = 12, size = 2, status = 'active' as Player['status'], unseen = 0, state = 'hunt' } = {}) {
  const scene = waiting(size)
  const { sim, player } = scene
  sim.monster.withdraw()
  sim.monster.state = 'absent'
  player.status = status
  Object.assign(sim.drone, { state, target: player.id, body: { ...corridor, x: corridor.x + away }, yaw: -Math.PI / 2, battery: DRONE.batterySeconds, lastSeen: { ...player.body }, unseen, fixIn: DRONE.fixSeconds, since: 0 })
  sim.drain()
  return { ...scene, drone: sim.drone }
}

function run(sim: Simulation, player: Player, x: number, z: number) {
  return () => {
    const next = sim.world.move(player.body, x * 0.05, z * 0.05, 0.28)
    sim.applyInput(player.id, { ...next, yaw: 0, pitch: 0, crouched: false, height: 0, light: true })
  }
}

function until(sim: Simulation, isDone: () => boolean, each?: () => void) {
  for (let time = 0; time < DRONE.batterySeconds + 2 && !isDone(); time += 0.05) tick(sim, 0.05, each)
  expect(isDone()).toBe(true)
}

describe('drone launch', () => {
  it.each(nights)('night %i', (night) => {
    const { sim } = waiting(2, night)
    tick(sim, RIDE_IN, () => sim.drone.isFlying || sim.monster.place(FAR_AWAY, false))
    expect(sim.drone.isFlying).toBe(hasDanger(night, 'drone'))
  })

  it('replaces Pantemannen out of sight', () => {
    const { sim, player } = waiting(1)
    tick(sim, RIDE_IN)
    const drone = sim.drone.view()!
    expect(sim.monster.state).toBe('absent')
    expect(drone.target).toBe(player.id)
    expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'drone', act: 'locked', player: player.id }))
  })

  it.each([
    ['too early', (sim: Simulation) => (sim.elapsed = 0)],
    ['after six', (sim: Simulation) => (sim.elapsed = NIGHT_SECONDS)],
    ['during a chase', (sim: Simulation) => sim.monster.alert(sim.standing()[0])],
    ['while everybody hides', (sim: Simulation) => sim.standing().forEach((player) => (player.status = 'hidden'))],
    ['during an objective', (sim: Simulation) => expect(sim.objectives.launch('switches')).toBe(true)],
  ])('waits: %s', (_, prepare) => {
    const { sim } = waiting()
    prepare(sim)
    tick(sim, 1)
    expect(sim.drone.isFlying).toBe(false)
  })

  it('happens once a night and again after a retry', () => {
    const { sim } = hunting()
    until(sim, () => !sim.drone.isFlying)
    tick(sim, 20)
    expect(listActs(sim.drain()).filter((act) => act === 'blast')).toHaveLength(1)
    expect(sim.drone.isFlying).toBe(false)
    sim.startNight(findFirstNight('drone'))
    sim.monster.place(FAR_AWAY, false)
    sim.elapsed = DRONE.launchSeconds[1]
    tick(sim, RIDE_IN)
    expect(sim.drone.isFlying).toBe(true)
  })

  it('holds objectives back', () => {
    const { sim } = hunting({ away: 25 })
    Object.assign(sim.objectives, { plan: ['switches'], calm: 0 })
    tick(sim, 1)
    expect(sim.objectives.current).toBeNull()
  })
})

describe('drone hunt', () => {
  it('outruns a sprint', () => {
    expect(DRONE.speed).toBeGreaterThan(SPEED.sprint)
    const { sim, player } = hunting()
    until(sim, () => !sim.drone.isFlying, run(sim, player, -SPEED.sprint, 0))
    expect(listDowned(sim)).toEqual([player])
  })

  it('downs who stands still and blames the drone', () => {
    const { sim, player } = hunting()
    until(sim, () => !sim.drone.isFlying)
    const events = sim.drain()
    expect(listActs(events)).toEqual(['aim', 'blast'])
    expect(events).toContainEqual(expect.objectContaining({ type: 'caught', player: player.id, by: 'drone' }))
  })

  it('warns before the dive', () => {
    const { sim, player } = hunting({ away: DRONE.diveFrom - 0.3 })
    tick(sim, DRONE.aimSeconds)
    expect(player.status).toBe('active')
  })

  it('follows the next player when the target is gone', () => {
    const { sim, player, others } = hunting({ away: 25 })
    player.status = 'left'
    tick(sim, 0.1)
    expect(sim.drone.view()?.target).toBe(others[0].id)
  })

  it('ends when the battery does', () => {
    const { sim, player } = hunting({ away: 25 })
    player.body = { ...elsewhere, floor: 2 }
    Object.assign(sim.drone, { battery: 0.5 })
    tick(sim, 1)
    expect(sim.drone.view()).toBeNull()
    expect(listDowned(sim)).toEqual([])
  })

  it('brings Pantemannen back', () => {
    const { sim } = hunting()
    until(sim, () => !sim.drone.isFlying)
    expect(sim.monster.state).not.toBe('absent')
  })
})

describe('drone escape', () => {
  it.each([
    ['unseen', Infinity, 'hidden'],
    ['seen', 0, 'downed'],
  ])('locker entered %s', (_, unseen, status) => {
    const { sim, player } = hunting({ status: 'hidden', unseen })
    until(sim, () => !sim.drone.isFlying)
    expect(player.status).toBe(status)
  })

  it('sidestep out of the dive', () => {
    const { sim, player, drone } = hunting({ away: 4, state: 'dive' })
    player.body = { ...corridor, z: corridor.z + DRONE.blast + 0.1 }
    until(sim, () => !drone.isFlying)
    expect(player.status).toBe('active')
  })

  it.each([
    ['far', DRONE.blast + 1.5, 'active'],
    ['close', 1.2, 'downed'],
  ])('bottle from %s', (_, away, status) => {
    const { sim, player, drone } = hunting({ away })
    carry(player, ['bottle'])
    sim.act(player.id, { type: 'throw', yaw: Math.PI / 2, pitch: 0 })
    until(sim, () => !drone.isFlying)
    expect(player.status).toBe(status)
    expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'smash', hit: false }))
  })

  it.each([
    ['sheltered', (player: Player) => (player.sheltered = 60)],
    ['in Bliss', (player: Player) => (player.body = { floor: BLISS.floor, x: (BLISS.rects[0].x0 + BLISS.rects[0].x1) / 2, z: (BLISS.rects[0].z0 + BLISS.rects[0].z1) / 2 })],
  ])('safe while %s', (_, protect) => {
    const { sim, player } = hunting()
    protect(player)
    Object.assign(sim.drone, { body: { ...player.body, x: player.body.x + 1 }, battery: 0.01 })
    tick(sim, 0.1)
    expect(sim.drone.isFlying).toBe(false)
    expect(player.status).toBe('active')
  })
})

describe('drone blast', () => {
  function crowd(spots: Body[]) {
    const scene = hunting({ size: spots.length, away: 0.5, state: 'dive' })
    const players = [...scene.sim.players.values()]
    players.forEach((player, index) => (player.body = spots[index]))
    tick(scene.sim, 0.1)
    expect(scene.sim.drone.isFlying).toBe(false)
    return { ...scene, players }
  }

  it.each([2, 3, 4, 5])('downs one of %i at most', (size) => {
    const { sim } = crowd(Array.from({ length: size }, () => ({ ...corridor })))
    expect(listDowned(sim)).toHaveLength(1)
  })

  it('takes the nearest', () => {
    const { players } = crowd([{ ...corridor, x: corridor.x - 1.2 }, { ...corridor }, { ...corridor, floor: 1 }])
    expect(players.map(({ status }) => status)).toEqual(['active', 'downed', 'active'])
  })

  it('spares a lone player the first time only', () => {
    const { sim, player } = hunting({ size: 1 })
    until(sim, () => !sim.drone.isFlying)
    expect(player).toMatchObject({ status: 'downed', recovering: true })
    expect(sim.phase).toBe('playing')
    const again = hunting({ size: 1 })
    again.sim.mercy = true
    until(again.sim, () => !again.sim.drone.isFlying)
    expect(again.sim.phase).toBe('lost')
  })

  it('stays out of the snapshot afterwards', () => {
    const { sim, player } = hunting()
    expect(sim.snapshot(player.id).drone).toMatchObject({ state: 'hunt', target: player.id })
    until(sim, () => !sim.drone.isFlying)
    expect(sim.snapshot(player.id).drone).toBeNull()
  })
})

describe('drone doors', () => {
  it('holds it up, then gives way', () => {
    const { sim, player, drone } = hunting()
    const door = doors.find(({ floor, kind, alongX, x, z, id }) => floor === 0 && kind === 'single' && alongX && !sim.world.doorLocked[id] && [-3, 3].every((side) => walkableLine(floor, { x, z: z + side }, { x, z }, true)))!
    sim.setDoor(door.id, true, false)
    sim.setDoor(door.id, false, false)
    player.body = { floor: door.floor, x: door.x, z: door.z - 3 }
    Object.assign(drone, { body: { floor: door.floor, x: door.x, z: door.z + 0.9 }, lastSeen: { ...player.body } })
    tick(sim, DRONE.doorSeconds - 0.3)
    expect(sim.world.doorOpen[door.id]).toBe(false)
    expect(drone.view()?.state).toBe('hunt')
    tick(sim, 0.6)
    expect(sim.world.doorOpen[door.id]).toBe(true)
  })
})

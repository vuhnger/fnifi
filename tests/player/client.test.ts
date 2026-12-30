import { afterEach, describe, expect, it } from 'vitest'
import { startServer } from '../../server/app.ts'
import { EXIT, MACHINE, LOTTERY_PANEL, MACHINES, START, doors, heightAt, insideExit, stairs } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { LIFT, LIFT_PANEL, liftButtons, liftDoorOn } from '../../shared/objects/lift.ts'
import { seatLook } from '../../shared/player/look.ts'
import { distance } from '../../shared/common/math.ts'
import { createRng } from '../../shared/common/rng.ts'
import { INPUT_RATE } from '../../shared/game/protocol.ts'
import { LAST_NIGHT } from '../../shared/game/nights.ts'
import { BAG_SIZE, SPEED, STAMINA_SECONDS } from '../../shared/game/rules.ts'
import { nightRules } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { PlayerView } from '../../shared/game/state.ts'
import { World } from '../../shared/map/world.ts'
import { LocalSession, NetSession } from '../../src/game/session/session.ts'
import { type Surroundings, type View, findTarget } from '../../src/game/player/targets.ts'
import { Clock, type Pose, Track, follow } from '../../src/render/engine/track.ts'
import { type Intent, Walker } from '../../src/game/player/walker.ts'
import { onStair } from '../support/stairs.ts'

const still: Intent = { forward: 0, strafe: 0, sprint: false, crouch: false }
const corridor = { floor: 0 as const, x: 75, z: 15.4 }

describe('proceed', () => {
  it('only lets the host start and advances one night after a win', () => {
    const sim = new Simulation(4)
    sim.addPlayer('host', 'A')
    sim.addPlayer('guest', 'B')
    sim.proceed('guest')
    expect(sim.phase).toBe('lobby')
    sim.proceed('host')
    expect([sim.phase, sim.night]).toEqual(['playing', 1])
    sim.phase = 'won'
    sim.proceed('host')
    expect([sim.phase, sim.night]).toEqual(['playing', 2])
    sim.phase = 'lost'
    sim.proceed('host')
    expect([sim.phase, sim.night]).toEqual(['playing', 2])
    sim.startNight(LAST_NIGHT)
    sim.phase = 'ending'
    sim.proceed('host')
    expect(sim.phase).toBe('lobby')
  })
})

describe('track', () => {
  const pose = (x: number, yaw = 0): Pose => ({ floor: 0, x, z: 0, yaw, speed: 1 })

  it('blends between samples and turns the short way round', () => {
    const track = new Track()
    track.push(1, pose(0, 3))
    track.push(2, pose(2, -3))
    const middle = track.at(1.5)!
    expect(middle.x).toBeCloseTo(1)
    expect(Math.abs(Math.atan2(Math.sin(middle.yaw), Math.cos(middle.yaw)))).toBeCloseTo(Math.PI, 1)
  })

  it('does not slide across a teleport', () => {
    const track = new Track()
    track.push(1, pose(0))
    track.push(2, pose(50))
    expect(track.at(1.2)!.x).toBe(50)
  })

  it('starts over when time restarts', () => {
    const track = new Track()
    track.push(100, pose(0))
    track.push(1, pose(7))
    expect(track.at(1)!.x).toBe(7)
  })

  it('catches up with a friend who was held up instead of jumping', () => {
    let shown = follow(null, pose(0), 0.02)
    expect(shown.x).toBe(0)
    shown = follow(shown, pose(1), 0.02)
    expect(shown.x).toBeCloseTo(0.15)
    for (let i = 0; i < 10; i++) shown = follow(shown, pose(1), 0.02)
    expect(shown.x).toBe(1)
    expect(follow(shown, pose(20), 0.02).x).toBe(20)
  })

  it('keeps the clock behind the latest snapshot and resyncs after a gap', () => {
    const clock = new Clock()
    expect(clock.update(0.016, 10, 0.1)).toBeCloseTo(9.9)
    expect(clock.update(0.016, 10.016, 0.1)).toBeCloseTo(9.916)
    expect(clock.update(0.016, 30, 0.1)).toBeCloseTo(29.9)
  })

  it('plays snapshots that arrive unevenly at an even pace', () => {
    const rng = createRng(3)
    const clock = new Clock()
    const frame = 1 / 60
    const lateness = (sent: number) => (Math.floor(sent) % 3 === 2 && sent % 1 < 0.2 ? 0.2 - (sent % 1) : rng() * 0.03)
    const arrivals = Array.from({ length: 600 }, (_, index) => ({ sent: index / 20, at: index / 20 + 0.05 + lateness(index / 20) }))
    let before = 0
    let frozen = 0
    for (let now = 0.1; now < 29; now += frame) {
      const latest = Math.max(...arrivals.filter(({ at }) => at <= now).map(({ sent }) => sent))
      const time = clock.update(frame, latest, 0.05)
      expect(time).toBeLessThanOrEqual(latest)
      if (now > 8) {
        expect(time - before).toBeLessThan(frame * 1.2)
        expect(now - time).toBeLessThan(0.45)
        if (time - before < frame * 0.8) frozen++
      }
      before = time
    }
    expect(frozen).toBeLessThan(10)
  })
})

describe('walker', () => {
  it('keeps the steps it took while a correction was on its way', () => {
    const walker = new Walker({ ...corridor, x: corridor.x + 2 })
    walker.correct({ asked: { ...corridor, x: corridor.x + 1 }, body: { ...corridor } }, new World())
    expect(walker.body.x).toBeCloseTo(corridor.x + 1)
    walker.correct({ asked: { ...corridor, x: corridor.x - 40 }, body: { ...corridor } }, new World())
    expect(walker.body.x).toBeCloseTo(corridor.x)
  })

  const run = (walker: Walker, seconds: number, intent: Intent, world = new World()) => {
    let steps = 0
    for (let time = 0; time < seconds; time += 1 / 60) if (walker.step(1 / 60, intent, world)) steps++
    return steps
  }

  const sprintLaps = (walker: Walker, seconds: number) => {
    for (let lap = 0; lap < seconds && walker.stamina > 0; lap += 2) {
      walker.place({ floor: 0, x: 20, z: 17 }, Math.PI / 2)
      run(walker, 2, { ...still, forward: 1, sprint: true })
    }
  }

  it('walks where it looks and strafes to the right hand side', () => {
    const walker = new Walker(corridor)
    walker.yaw = Math.PI / 2
    const steps = run(walker, 2, { ...still, forward: 1 })
    expect(walker.body.x - corridor.x).toBeGreaterThan(SPEED.walk * 1.7)
    expect(steps).toBeGreaterThan(4)
    walker.place(corridor)
    run(walker, 0.3, { ...still, strafe: 1 })
    expect(walker.body.z).toBeGreaterThan(corridor.z)
  })

  it('runs out of breath and walks on evenly while the key stays down', () => {
    const walker = new Walker(corridor)
    walker.yaw = Math.PI / 2
    const sprint = () => {
      walker.body = { floor: 0, x: 20, z: 17 }
      run(walker, 1 / 60, { ...still, forward: 1, sprint: true })
      return walker.speed
    }
    while (walker.stamina > 0) sprint()
    for (let i = 0; i < 30; i++) sprint()
    const speeds = Array.from({ length: 300 }, sprint)
    expect(Math.min(...speeds)).toBeGreaterThan(SPEED.walk * 0.9)
    expect(Math.max(...speeds)).toBeLessThan(SPEED.walk * 1.05)
    expect(walker.stamina).toBe(0)
    run(walker, 1, { ...still, forward: 1 })
    expect(walker.stamina).toBeGreaterThan(0)
  })

  it.each([0.02, 0.1, 0.29, 0.6])('sprints at once with %f of the breath left after running out', (share) => {
    const walker = new Walker(corridor)
    sprintLaps(walker, STAMINA_SECONDS + 10)
    while (walker.stamina < share) run(walker, 1 / 60, still)
    walker.place({ floor: 0, x: 20, z: 17 }, Math.PI / 2)
    run(walker, 1 / 60, { ...still, forward: 1, sprint: true })
    expect(walker.sprinting).toBe(true)
    run(walker, 0.2, { ...still, forward: 1, sprint: true })
    expect(walker.speed).toBeGreaterThan(SPEED.walk * 1.4)
  })

  it('jumps for free and lands once', () => {
    const walker = new Walker(corridor)
    walker.jump()
    const heights: number[] = []
    let landings = 0
    for (let i = 0; i < 90; i++) {
      walker.step(1 / 60, still, new World())
      heights.push(walker.height)
      if (walker.hasLanded) landings++
      expect(walker.stamina).toBe(1)
    }
    expect(Math.max(...heights)).toBeCloseTo(0.49, 1)
    expect(walker.height).toBe(0)
    expect(landings).toBe(1)
  })

  it('keeps jumping while asked to, on the ground long enough between jumps to be heard', () => {
    const walker = new Walker(corridor)
    const grounded: number[] = []
    for (let i = 0; i < 180; i++) {
      walker.jump()
      walker.step(1 / 60, still, new World())
      if (walker.hasLanded) grounded.push(0)
      if (walker.height === 0 && grounded.length) grounded[grounded.length - 1]! += 1 / 60
    }
    expect(grounded.length).toBeGreaterThanOrEqual(3)
    for (const seconds of grounded.slice(0, -1)) expect(seconds).toBeGreaterThan(1 / INPUT_RATE)
  })

  it('jumps out of breath, but neither in the air nor while crouching', () => {
    const walker = new Walker(corridor)
    walker.stamina = 0
    walker.jump()
    run(walker, 0.2, still)
    const rising = walker.height
    expect(rising).toBeGreaterThan(0.3)
    run(walker, 0.15, still)
    walker.jump()
    run(walker, 0.2, still)
    expect(walker.height).toBeLessThan(rising)
    run(walker, 2, { ...still, crouch: true })
    walker.jump()
    run(walker, 0.1, { ...still, crouch: true })
    expect(walker.height).toBe(0)
  })

  it('runs until the breath is spent', () => {
    const walker = new Walker(corridor)
    walker.yaw = Math.PI / 2
    const sprint = { ...still, forward: 1, sprint: true }
    run(walker, STAMINA_SECONDS - 0.5, sprint)
    expect(walker.stamina).toBeGreaterThan(0)
    run(walker, 1, sprint)
    expect(walker.sprinting).toBe(false)
  })

  it.each([1, 2, 3, 4])('gets a few strides ahead of him on one breath on night %i, and has it back for the next chase', (night) => {
    const hall = { floor: 0 as const, x: 20, z: 17 }
    const walker = new Walker(hall)
    walker.yaw = Math.PI / 2
    let ahead = 0
    while (walker.stamina > 0) {
      walker.body = { ...hall }
      run(walker, 0.5, { ...still, forward: 1, sprint: true })
      ahead += walker.body.x - hall.x - nightRules[night - 1].run / 2
    }
    expect(ahead).toBeGreaterThan(3)
    run(walker, 10, still)
    expect(walker.stamina).toBe(1)
  })

  it('is stopped by walls', () => {
    const walker = new Walker(corridor)
    walker.yaw = 0
    run(walker, 8, { ...still, forward: 1 })
    expect(walker.body.z).toBeLessThan(19.5)
  })
})

describe('targets', () => {
  const self = { id: 'me', bag: [], deliveries: [], status: 'active' } as unknown as PlayerView
  const parked = { floor: 0 as const, x: corridor.x + 1.2, z: corridor.z, yaw: 0 }
  const around = (changes: Partial<Surroundings> = {}): Surroundings => ({ world: new World(), items: [], players: [self], self, night: 1, quota: 6, deposited: 0, prize: 0, powered: true, exitOpen: false, microwave: { stage: 'empty', left: 0, wanted: false }, printer: { stage: 'empty', left: 0 }, lift: { floor: 0, stops: [] }, traps: [], universe: { isOpen: true, planets: [] }, descent: { isOpen: true, level: 1, operator: null, run: null }, bike: { ...parked, isLooted: false }, monster: { state: 'patrol', riding: true } as Surroundings['monster'], ...changes })
  const facing = (from: { floor: number; x: number; z: number }, to: { x: number; z: number }, y = 0): View => {
    const eye = from.floor * 4 + 1.62
    return { ...from, eye, yaw: Math.atan2(to.x - from.x, to.z - from.z), pitch: Math.atan2(y - eye, Math.hypot(to.x - from.x, to.z - from.z)) }
  }
  const can = { id: 9, kind: 'can' as const, floor: 0 as const, x: corridor.x + 1.2, y: 0, z: corridor.z, note: 0, machine: 0 }

  it('finds the bottle under the crosshair but not one behind the back', () => {
    expect(findTarget(facing(corridor, can), around({ items: [can] }))).toMatchObject({ kind: 'item', action: { type: 'item', id: 9 } })
    expect(findTarget(facing(corridor, { x: corridor.x - 3, z: corridor.z }), around({ items: [can] }))).toBeNull()
  })

  it('offers the bottles on his bike only while he has left it and there is something to take and room for it', () => {
    const afoot = { state: 'patrol', riding: false } as Surroundings['monster']
    const view = facing(corridor, parked)
    expect(findTarget(view, around({ monster: afoot }))).toEqual({ kind: 'bike', action: { type: 'hold', kind: 'bike' } })
    expect(findTarget(view, around())).toBeNull()
    expect(findTarget(view, around({ monster: { ...afoot, state: 'absent' } }))).toBeNull()
    expect(findTarget(view, around({ monster: afoot, bike: { ...parked, isLooted: true } }))).toBeNull()
    expect(findTarget(view, around({ monster: afoot, self: { ...self, bag: Array(BAG_SIZE).fill('can') } }))).toBeNull()
  })

  it('offers to revive a friend from head to foot, before the bottles they dropped, also in the lift', () => {
    const lying = (at: { floor: number; x: number; z: number }) => ({ ...self, ...at, id: 'friend', name: 'Bo', status: 'downed' }) as PlayerView
    const revive = { kind: 'revive', action: { type: 'hold', kind: 'revive', player: 'friend' } }
    for (const along of [-0.8, 0, 0.8]) {
      expect(findTarget(facing(corridor, { x: can.x, z: can.z + along }), around({ items: [can], players: [self, lying(can)] }))).toMatchObject(revive)
    }
    const inCab = { floor: 2 as const, x: LIFT.x, z: LIFT.z }
    expect(findTarget(facing(inCab, { x: LIFT.x, z: LIFT.z + 0.5 }, 8.3), around({ players: [self, lying({ ...inCab, z: LIFT.z + 0.5 })] }))).toMatchObject(revive)
  })

  it('offers to revive a friend anywhere on the stairs and lets the helper finish', () => {
    for (const stair of stairs.filter(({ isSpiral }) => !isSpiral)) {
      for (const [mine, theirs] of [[0.3, 0.5], [0.45, 0.6], [0.6, 0.45], [0.7, 0.55]]) {
        const [helper, friend] = [onStair(stair, mine), onStair(stair, theirs)]
        const [from, to] = [helper, friend].map(({ floor, x, z }) => heightAt(floor, x, z))
        const view = { ...facing(helper, friend), eye: from + 1.62, pitch: Math.atan2(to - from - 1.62, distance(helper, friend)) }
        const lying = { ...self, ...friend, id: 'friend', name: 'Bo', status: 'downed' } as PlayerView
        const sim = new Simulation(3)
        const [ada, bo] = [sim.addPlayer('a', 'Ada')!, sim.addPlayer('friend', 'Bo')!]
        sim.startNight(1)
        bo.body = friend
        sim.capture(bo)
        ada.body = helper
        const target = findTarget(view, around({ players: [self, lying] }))
        expect(target).toMatchObject({ kind: 'revive' })
        sim.act('a', target!.action)
        expect(ada.hold).toMatchObject({ kind: 'revive', subject: 'friend' })
      }
    }
  })

  it('does not reach through walls', () => {
    const door = doors.find((entry) => entry.floor === 0 && entry.alongX && entry.kind === 'single')!
    const beside = { floor: 0 as const, x: door.x + door.width / 2 + 0.6, z: door.z + 0.6 }
    const behind = { ...can, x: beside.x, z: door.z - 0.6 }
    expect(findTarget(facing(beside, behind), around({ items: [behind] }))?.kind).not.toBe('item')
  })

  it('offers doors, lockers and the machine from in front of them', () => {
    const door = doors.find((entry) => entry.floor === 0 && entry.alongX)!
    expect(findTarget(facing({ floor: 0, x: door.x, z: door.z + 1.2 }, door, 1.4), around())).toMatchObject({ kind: 'door', action: { id: door.id } })
    const locker = lockers[0]
    const spot = { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 1.4, z: locker.z + Math.cos(locker.yaw) * 1.4 }
    expect(findTarget(facing(spot, locker, 1.2 + locker.floor * 4), around())).toMatchObject({ kind: 'locker', action: { id: locker.id } })
    const front = { floor: 0 as const, x: MACHINE.x + 1.5, z: MACHINE.z }
    expect(findTarget(facing(front, MACHINE, 1.2), around({ powered: false }))).toMatchObject({ kind: 'machine', ready: 'dark' })
    const tower = MACHINES.find(({ nights }) => nights[1] === 3)!
    const readyOn = (night: number) => findTarget(facing({ floor: tower.floor, x: tower.x + 1.5, z: tower.z }, tower, tower.floor * 4 + 1.2), around({ night, self: { ...self, bag: ['can'], deliveries: [MACHINES.indexOf(tower)] } }))
    expect(readyOn(3)).toMatchObject({ kind: 'machine', ready: 'feed' })
    expect(readyOn(4)).toMatchObject({ kind: 'machine', ready: 'off' })
  })

  it('offers a ticket at the lottery button and the return everywhere else on the machine', () => {
    const { y: height, ahead: front, buttons } = LOTTERY_PANEL
    const [button, back] = [buttons.ticket, buttons.return].map((side) => ({ side, y: height, ahead: front }))
    const slot = { side: 0, y: 1.02, ahead: 0.4 }
    for (const [index, machine] of MACHINES.entries()) {
      const { floor, x, z, yaw, nights: [night] } = machine
      const locate = (side: number, ahead: number) => ({ x: x + Math.cos(yaw) * side + Math.sin(yaw) * ahead, z: z - Math.sin(yaw) * side + Math.cos(yaw) * ahead })
      const findSpot = (side: number, spot: typeof slot, changes: Partial<Surroundings> = {}, gap = 1.4) =>
        findTarget(facing({ floor, ...locate(side, gap) }, locate(spot.side, spot.ahead), floor * 4 + spot.y), around({ night, prize: 5, self: { ...self, bag: ['can'], deliveries: [index] }, ...changes }))
      for (const [side, gap] of [-0.5, 0, 0.5].flatMap((side) => [0.9, 1.4, 1.9].map((gap) => [side, gap]))) {
        expect(findSpot(side, button, {}, gap), `${index}`).toMatchObject({ kind: 'ticket', ready: 'feed', prize: 5, action: { type: 'hold', kind: 'ticket' } })
        for (const spot of [slot, back]) expect(findSpot(side, spot, {}, gap), `${index}`).toMatchObject({ kind: 'machine', ready: 'feed' })
      }
      expect(findSpot(0, button, { prize: 0 })).toMatchObject({ kind: 'machine' })
      expect(findSpot(0, button, { powered: false })).toMatchObject({ ready: 'dark' })
      expect(findSpot(0, button, { deposited: 6 })).toMatchObject({ ready: 'closed' })
      expect(findSpot(0, button, { self: { ...self, bag: ['sack'] } })).toMatchObject({ ready: 'empty' })
      expect(findSpot(0, button, { self: { ...self, bag: ['can'], deliveries: [index + 1] } })).toMatchObject({ ready: 'elsewhere' })
    }
  })

  it('offers one lift button at a time in the cab, and the call from the landing', () => {
    const world = new World()
    const inCab = { floor: 2 as const, x: LIFT.x, z: LIFT.z }
    const press = (index: number, changes: Partial<Surroundings> = {}) => {
      const { right, up } = liftButtons[index]
      return findTarget(facing(inCab, { x: LIFT_PANEL.x - right, z: LIFT_PANEL.z }, inCab.floor * 4 + LIFT_PANEL.y + up), around({ world, ...changes }))
    }
    for (const { floor } of liftButtons) expect(press(floor)).toMatchObject({ kind: 'lift', state: 'ride', action: { type: 'lift', floor } })
    expect(press(4, { lift: { floor: 2, stops: [4] } })).toMatchObject({ state: 'coming' })
    expect(press(4, { powered: false })).toMatchObject({ state: 'dark' })
    const door = liftDoorOn(2)!
    const landing = facing({ floor: 2, x: door.x + 1.2, z: door.z }, door, 9.4)
    expect(findTarget(landing, around({ world }))).toMatchObject({ kind: 'lift', state: 'call', action: { floor: 2 } })
    world.doorLocked[door.id] = true
    expect(findTarget(landing, around({ world }))).toMatchObject({ state: 'locked' })
    expect(press(2)).toMatchObject({ state: 'locked' })
    world.doorLocked[door.id] = false
    world.doorOpen[door.id] = true
    expect(findTarget(landing, around({ world }))).toBeNull()
  })

  it('knows whether the way out is open', () => {
    expect(findTarget(facing(START, EXIT, 1.4), around({ exitOpen: true }))?.kind).toBeUndefined()
    const findExit = (changes: Partial<Surroundings>) => findTarget(facing(insideExit(1.8), EXIT, 1.4), around(changes))
    expect(findExit({ exitOpen: true })).toMatchObject({ kind: 'exit', ready: 'open' })
    expect(findExit({})).toMatchObject({ kind: 'exit', ready: 'locked' })
    expect(findExit({ self: { ...self, bag: ['key'] } })).toMatchObject({ kind: 'exit', ready: 'key' })
  })
})

describe('sessions', () => {
  let server: Awaited<ReturnType<typeof startServer>> | null = null
  afterEach(async () => {
    await server?.close()
    server = null
  })

  it('runs a local night and reports what happened', () => {
    const session = new LocalSession(1, 'A')
    expect(session.snapshot.phase).toBe('playing')
    expect(session.drain().map((event) => event.type)).toContain('night')
    for (let i = 0; i < 60; i++) session.update(1 / 60)
    expect(session.snapshot.elapsed).toBeCloseTo(1, 1)
    session.input({ ...START, x: START.x + 40, yaw: 0, pitch: 0, crouched: false, height: 0, light: true })
    expect(session.correction()).not.toBeNull()
  })

  it('lets two clients share a night over the network', async () => {
    server = await startServer({ host: '127.0.0.1', port: 0, root: 'public', trustedProxy: '', origins: [], maxRooms: 5 })
    const url = `ws://127.0.0.1:${server.port}/ws`
    const host = await NetSession.open(url, { name: 'A', look: seatLook(0), night: 1, mode: 'nights' }, null)
    const guest = await NetSession.open(url, { name: 'B', look: seatLook(1), night: 1, mode: 'nights' }, host.code)
    host.proceed()
    await expect.poll(() => guest.snapshot.phase).toBe('playing')
    const start = guest.snapshot.players.find((player) => player.id === guest.id)!
    guest.input({ floor: start.floor, x: start.x, z: start.z + 0.2, yaw: 1, pitch: 0, crouched: true, height: 0, light: false })
    guest.update(1)
    await expect.poll(() => host.snapshot.players.find((player) => player.id === guest.id)?.crouched).toBe(true)
    guest.leave()
    await expect.poll(() => host.snapshot.players.length).toBe(1)
    host.leave()
  })

  it('explains why joining failed', async () => {
    server = await startServer({ host: '127.0.0.1', port: 0, root: 'public', trustedProxy: '', origins: [], maxRooms: 5 })
    await expect(NetSession.open(`ws://127.0.0.1:${server.port}/ws`, { name: 'A', look: seatLook(0), night: 1, mode: 'nights' }, 'ZZZZZZ')).rejects.toBe('unavailable')
    await expect(NetSession.open('ws://127.0.0.1:1/ws', { name: 'A', look: seatLook(0), night: 1, mode: 'nights' }, null)).rejects.toBe('offline')
  })
})

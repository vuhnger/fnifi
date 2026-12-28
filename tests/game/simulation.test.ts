import { describe, expect, it } from 'vitest'
import { EXIT, MACHINE, MACHINES, NEST, START, doors, floors } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { getRules, getQuota } from '../../shared/game/nights.ts'
import { type ItemKind, BAG_SIZE, BREAKER, MAX_PLAYERS, PLAYER_RADIUS, isBottle } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { type GameEvent, finaleStages } from '../../shared/game/state.ts'
import { depositAll, tick, unlockEntrance, walkPath, carry } from '../support/bot.ts'
import { nightRules, bottleNights, FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { World, gap } from '../../shared/map/world.ts'
import { UNDERGROUND } from '../../shared/map/underground.ts'

function solo(night = 1, seed = 7) {
  const sim = new Simulation(seed)
  sim.addPlayer('a', 'Ada')
  sim.startNight(night)
  sim.drain()
  return { sim, ada: sim.players.get('a')! }
}

const quiet = (sim: Simulation) => {
  sim.monster.arrive = () => undefined
}

describe('a night', () => {
  it('is winnable by collecting, depositing and leaving', () => {
    const { sim, ada } = solo()
    quiet(sim)
    sim.layBottles()
    while (sim.deposited < sim.quota && sim.phase === 'playing') {
      while (ada.bag.length < Math.min(BAG_SIZE, sim.quota - sim.deposited) && sim.phase === 'playing') {
        const distance = (item: { floor: number; x: number; z: number }) => Math.hypot(item.x - ada.body.x, item.z - ada.body.z) + (item.floor === ada.body.floor ? 0 : 60)
        const item = sim.supplies.items.filter((entry) => isBottle(entry.kind)).sort((a, b) => distance(a) - distance(b))[0]
        walkPath(sim, 'a', item, 4)
        const before = ada.bag.length
        sim.act('a', { type: 'item', id: item.id })
        expect(ada.bag.length).toBe(before + 1)
      }
      depositAll(sim, 'a')
    }
    expect(sim.exitOpen).toBe(true)
    walkPath(sim, 'a', EXIT, 4)
    sim.act('a', { type: 'exit' })
    expect(sim.phase).toBe('won')
    expect(sim.money).toBeGreaterThanOrEqual(sim.quota * 2)
  })

  it('keeps the exit shut until the quota is met', () => {
    const { sim } = solo()
    walkPath(sim, 'a', EXIT)
    sim.act('a', { type: 'exit' })
    expect(sim.phase).toBe('playing')
  })

  it('does not keep money from a night that was lost', () => {
    const { sim, ada } = solo()
    sim.money = 12
    sim.mercy = true
    sim.capture(ada)
    expect(sim.phase).toBe('lost')
    sim.startNight(1)
    expect(sim.money).toBe(0)
  })

  it('opens the west wing on the second night', () => {
    const west = doors.find(({ floor, x }) => floor === 1 && x < 0)!
    expect(solo(1).sim.world.doorLocked[west.id]).toBe(true)
    expect(solo(2).sim.world.doorLocked[west.id]).toBe(false)
  })

  it('never hides quota bottles behind the locked door', () => {
    for (let seed = 0; seed < 12; seed++) {
      const { sim } = solo(1, seed)
      sim.layBottles()
      const reachable = sim.supplies.items.filter((item) => isBottle(item.kind) && !(item.floor === 1 && item.x < 0))
      expect(reachable.length).toBeGreaterThanOrEqual(sim.quota)
    }
  })

  it('asks for more bottles when more people play', () => {
    for (let night = 1; night <= 5; night++) expect(getQuota(night, 4)).toBeGreaterThan(getQuota(night, 1))
  })
})

describe('a lone player', () => {
  it('gets fewer bottles to return and a duller Pantemannen every night', () => {
    for (const night of bottleNights) {
      const [alone, together] = [getRules(night, 1), getRules(night, 2)]
      expect(getQuota(night, 1)).toBeLessThan(getQuota(night, 2))
      expect(alone.sight).toBeLessThan(together.sight)
      expect(alone.hearing).toBeLessThan(together.hearing)
      expect(alone.noticeSeconds).toBeGreaterThan(together.noticeSeconds)
    }
  })
})

describe('the quota', () => {
  it('depends on the team alone and is the same every night until the last bottle is returned', () => {
    for (const night of bottleNights) {
      expect(teamSizes.map((players) => getQuota(night, players))).toEqual([6, 8, 11, 14, 16, 19, 22])
    }
    expect(getQuota(SURGEON_NIGHT, 5)).toBe(0)
  })
})

describe('players', () => {
  it('cannot move faster than running speed', () => {
    const { sim, ada } = solo()
    const corrected = sim.applyInput('a', { floor: 0, x: START.x - 20, z: START.z + 2, yaw: 0, pitch: 0, crouched: false, height: 0, light: true })
    expect(corrected).not.toBeNull()
    expect(Math.hypot(ada.body.x - START.x, ada.body.z - START.z)).toBeLessThan(3)
  })

  it('cannot pick up things out of reach or carry more than the bag holds', () => {
    const { sim, ada } = solo()
    sim.layBottles()
    const item = sim.supplies.items.find((entry) => isBottle(entry.kind))!
    sim.act('a', { type: 'item', id: item.id })
    expect(ada.bag).toEqual([])
    carry(ada, Array<ItemKind>(BAG_SIZE).fill('can'))
    ada.body = { floor: item.floor, x: item.x, z: item.z }
    sim.act('a', { type: 'item', id: item.id })
    expect(ada.bag.length).toBe(BAG_SIZE)
    expect(sim.drain().some((event) => event.type === 'full')).toBe(true)
  })

  it.each(MACHINES.map((machine, index) => ({ ...machine, index })))('takes a bottle at machine $index on floor $floor', ({ index, floor, x, z, yaw, nights }) => {
    const { sim, ada } = solo(nights[0])
    quiet(sim)
    ada.body = { floor, x: x + Math.sin(yaw), z: z + Math.cos(yaw) }
    carry(ada, ['can'], index)
    sim.act('a', { type: 'hold', kind: 'machine' })
    tick(sim, 2)
    expect(sim.deposited).toBe(1)
    expect(sim.drain().filter((event) => event.type === 'deposit')).toMatchObject([{ machine: index }])
  })

  it('needs power to use the machine and can restore it at the breaker', () => {
    const { sim, ada } = solo(3)
    quiet(sim)
    sim.powered = false
    carry(ada, ['can'])
    ada.body = { floor: 0, x: MACHINE.x + 1.2, z: MACHINE.z }
    sim.act('a', { type: 'hold', kind: 'machine' })
    tick(sim, 3)
    expect(sim.deposited).toBe(0)
    ada.body = { ...BREAKER }
    sim.act('a', { type: 'hold', kind: 'breaker' })
    tick(sim, 3)
    expect(sim.powered).toBe(true)
  })

  it('drops the bag when caught and can be revived by a friend', () => {
    const sim = new Simulation(3)
    const ada = sim.addPlayer('a', 'Ada')!
    const bo = sim.addPlayer('b', 'Bo')!
    sim.startNight(1)
    quiet(sim)
    carry(ada, ['bottle', 'can'])
    const before = sim.supplies.items.length
    sim.capture(ada)
    expect(sim.phase).toBe('playing')
    expect(ada.status).toBe('downed')
    expect(sim.supplies.items.length).toBe(before + 2)
    bo.body = { ...ada.body, x: ada.body.x + 1 }
    sim.act('b', { type: 'hold', kind: 'revive', player: 'a' })
    tick(sim, 3.3)
    expect(ada.status).toBe('active')
  })

  it('keeps reviving while the helper shuffles about and stops when they walk away', () => {
    const sim = new Simulation(3)
    const ada = sim.addPlayer('a', 'Ada')!
    const bo = sim.addPlayer('b', 'Bo')!
    sim.startNight(1)
    quiet(sim)
    ada.body = { floor: 0, x: 75, z: 15.4 }
    bo.body = { ...ada.body, x: 76 }
    sim.capture(ada)
    const step = (x: number) => sim.applyInput('b', { floor: 0, x, z: 15.4, yaw: 0, pitch: 0, height: 0, crouched: false, light: false })
    sim.act('b', { type: 'hold', kind: 'revive', player: 'a' })
    tick(sim, 1)
    step(76.3)
    expect(bo.hold).toMatchObject({ kind: 'revive', subject: 'a' })
    for (let x = 76.6; x < 78.6; x += 0.3) {
      tick(sim, 0.2)
      step(x)
    }
    expect(bo.hold).toBeNull()
    expect(ada.status).toBe('downed')
  })

  it('loses the night when everyone is down and hands over the host role', () => {
    const sim = new Simulation(3)
    sim.addPlayer('a', 'Ada')
    const bo = sim.addPlayer('b', 'Bo')!
    sim.startNight(1)
    sim.capture(sim.players.get('a')!)
    sim.capture(bo)
    expect(sim.phase).toBe('lost')
    sim.removePlayer('a')
    expect(bo.host).toBe(true)
  })

  it('takes seven players and refuses an eighth', () => {
    const sim = new Simulation(1)
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) expect(sim.addPlayer(id, id)).not.toBeNull()
    expect(sim.addPlayer('h', 'h')).toBeNull()
  })

  it('starts everybody on free floor of their own, in a jacket of their own', () => {
    const players = [...createTeam(MAX_PLAYERS, 1, 1).sim.players.values()]
    for (const { body } of players) expect(new World().move(body, 0, 0, PLAYER_RADIUS)).toMatchObject(body)
    for (const { body } of players) expect(isWalkable(body)).toBe(true)
    for (const { id, body } of players) for (const other of players) if (other.id !== id) expect(gap(body, other.body)).toBeGreaterThan(PLAYER_RADIUS * 2)
    expect(new Set(players.map(({ look }) => look.jacket)).size).toBe(MAX_PLAYERS)
  })
})

describe('the last bottle', () => {
  const lastNight = () => {
    const { sim, ada } = solo(5)
    quiet(sim)
    unlockEntrance(sim)
    ada.body = { floor: 0, x: MACHINE.x + 1.2, z: MACHINE.z }
    while (sim.finale!.view().stage < finaleStages.pantemannen.indexOf('choice')) sim.finale!.next()
    const last = sim.supplies.items.find((item) => item.kind === 'last')!
    expect(sim.exitOpen).toBe(false)
    sim.act('a', { type: 'item', id: last.id })
    expect(ada.bag).toEqual(['last'])
    return { sim, ada }
  }

  it('makes the player the heir when it is fed to the machine', () => {
    const { sim } = lastNight()
    sim.act('a', { type: 'hold', kind: 'machine' })
    tick(sim, 1)
    expect(sim.ending).toBe('heir')
  })

  it('lets everyone go home when it is carried to the nest', () => {
    const { sim, ada } = lastNight()
    ada.body = { ...NEST }
    sim.act('a', { type: 'nest' })
    expect(sim.ending).toBe('home')
  })
})

describe('Pantemannen', () => {
  const corridor = (night = 2) => {
    const made = solo(night, 8)
    made.sim.players.get('a')!.light = true
    made.ada.body = { floor: 1, x: 70, z: 15 }
    made.sim.monster.place({ floor: 1, x: 58, z: 14.6 }, false)
    made.sim.monster.yaw = Math.PI / 2
    return made
  }

  it('notices, chases and catches someone standing in the light', () => {
    const { sim } = corridor()
    sim.mercy = true
    tick(sim, 8)
    const events = sim.drain()
    expect(events.some((event) => event.type === 'chase')).toBe(true)
    expect(events.some((event) => event.type === 'caught' && event.fatal)).toBe(true)
    expect(sim.phase).toBe('lost')
  })

  it('does not see through walls', () => {
    const { sim, ada } = corridor()
    ada.body = { floor: 1, x: 70, z: 5 }
    expect(sim.monster.sees(ada)).toBe(false)
  })

  it('can be stunned by a thrown bottle', () => {
    const { sim, ada } = corridor()
    carry(ada, ['bottle'])
    sim.act('a', { type: 'throw', yaw: Math.atan2(58 - 70, 14.6 - 15), pitch: 0 })
    tick(sim, 1.4)
    expect(sim.drain().some((event) => event.type === 'smash' && event.hit)).toBe(true)
    expect(sim.monster.state).toBe('stunned')
  })

  it('pulls out a player it saw climbing into a locker', () => {
    const { sim, ada } = solo(2)
    const locker = lockers.find((entry) => entry.floor === 0)!
    const front = { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.8, z: locker.z + Math.cos(locker.yaw) * 0.8 }
    sim.mercy = true
    ada.body = { ...front }
    sim.monster.place({ ...front, x: front.x + Math.sin(locker.yaw) * 2.2, z: front.z + Math.cos(locker.yaw) * 2.2 }, false)
    sim.monster.alert(ada)
    sim.act('a', { type: 'locker', id: locker.id })
    expect(ada.status).toBe('hidden')
    tick(sim, 5)
    expect(sim.phase).toBe('lost')
  })

  it('hears someone land from a jump, but not while they are in the air', () => {
    const { sim, ada } = corridor()
    sim.monster.yaw = -Math.PI / 2
    ada.body = { floor: 1, x: 62, z: 15 }
    const input = { ...ada.body, yaw: 0, pitch: 0, crouched: false, light: false }
    sim.applyInput('a', { ...input, height: 0.4 })
    expect(sim.snapshot().players[0].height).toBe(0.4)
    expect(sim.monster.state).not.toBe('investigate')
    sim.applyInput('a', { ...input, height: 0 })
    expect(sim.monster.state).toBe('investigate')
  })

  it('follows a noise', () => {
    const { sim } = corridor()
    sim.monster.yaw = -Math.PI / 2
    sim.monster.hear({ floor: 1, x: 52, z: 14.6 }, 20)
    expect(sim.monster.state).toBe('investigate')
  })

  it('keeps moving through the whole night without leaving the building or freezing', () => {
    const visited = new Set<number>()
    const hideouts = [lockers.findIndex(({ floor }) => floor === -1), lockers.length - 1]
    for (const { locker, seed } of [21, 22, 23, 24].flatMap((seed) => hideouts.map((locker) => ({ locker, seed })))) {
      const { sim, ada } = solo(4, seed)
      ada.status = 'hidden'
      ada.locker = locker
      ada.body = { ...lockers[locker] }
      const modes = new Set<boolean>()
      let still = 0
      let longest = 0
      const events: GameEvent[] = []
      for (let time = 0; time < 400 && sim.phase === 'playing'; time += 0.1) {
        sim.update(0.1)
        events.push(...sim.drain())
        if (sim.monster.state === 'absent') continue
        visited.add(sim.monster.body.floor)
        modes.add(sim.monster.riding)
        still = sim.monster.speed < 0.05 ? still + 0.1 : 0
        longest = Math.max(longest, still)
      }
      expect(modes.size).toBe(2)
      expect(longest).toBeLessThan(12)
    }
    expect([...visited].sort((a, b) => a - b)).toEqual(floors.filter((floor) => floor !== UNDERGROUND))
  }, 60000)

  it('gets harder every night', () => {
    for (const night of bottleNights.slice(1).filter((later) => later <= FIGHT_NIGHT)) {
      expect(nightRules[night - 1].run).toBeGreaterThan(nightRules[night - 2].run)
      expect(nightRules[night - 1].arrival).toBeLessThan(nightRules[night - 2].arrival)
    }
  })
})

describe('events', () => {
  it('stages a variety of scares through two nights', () => {
    const kinds = new Set<string>()
    for (const seed of [5, 6]) {
      const { sim, ada } = solo(3, seed)
      quiet(sim)
      ada.body = { floor: 0, x: 80, z: 15.5 }
      ada.yaw = -Math.PI / 2
      for (let i = 0; i < 460; i++) {
        sim.update(1)
        for (const event of sim.drain()) if (event.type === 'scare') kinds.add(event.kind)
      }
    }
    expect(kinds.size).toBeGreaterThanOrEqual(6)
  })
})

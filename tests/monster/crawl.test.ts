import { describe, expect, it } from 'vitest'
import { CEILING_HEIGHT, rooms } from '../../shared/map/building.ts'
import { clingable } from '../../shared/monster/climbing.ts'
import { doorAt, isWalkable } from '../../shared/map/grid.ts'
import { createRegion } from '../../shared/map/nav.ts'
import { EYE_STANDING } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent, MonsterView } from '../../shared/game/state.ts'
import { REPLICA_FLOOR } from '../../shared/map/terminals.ts'
import { SPACE_FLOOR } from '../../shared/map/universe.ts'
import type { Body } from '../../shared/map/world.ts'
import { createTeam } from '../support/team.ts'
import { carry } from '../support/bot.ts'

const STEP = 0.05
const HEAD_ROOM = 2.13
const gap = (a: Body, b: Body) => (a.floor === b.floor ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity)

type Frame = { time: number; before: MonsterView; after: MonsterView; events: GameEvent[]; sim: Simulation }

function still(seed: number, night: number) {
  const sim = new Simulation(seed)
  const ada = sim.addPlayer('a', 'Ada')!
  sim.startNight(night)
  sim.drain()
  return { sim, ada }
}

function watch(sim: Simulation, seconds: number, each: (frame: Frame) => void) {
  let before = sim.monster.view()
  for (let time = 0; time < seconds && sim.phase === 'playing'; time += STEP) {
    sim.update(STEP)
    const after = sim.monster.view()
    each({ time, before, after, events: sim.drain(), sim })
    before = after
  }
}

function hiddenNight(seed: number, night: number, each: (frame: Frame) => void) {
  const { sim, ada } = still(seed, night)
  ada.status = 'hidden'
  watch(sim, 300, each)
}

const ceilingSpots = (length: number) =>
  rooms.flatMap((room) =>
    room.rects.flatMap((area): { from: Body; to: Body }[] => {
      const x = (area.x0 + area.x1) / 2
      const z = (area.z0 + area.z1) / 2
      const from = { floor: room.floor, x: x - length / 2, z }
      const to = { floor: room.floor, x: x + length / 2, z }
      return x - length / 2 > area.x0 + 1 && x + length / 2 < area.x1 - 1 && [from, to].every((body) => isWalkable(body) && clingable(body)) ? [{ from, to }] : []
    }),
  )

function aloft(seed: number, length: number) {
  const { sim, ada } = still(seed, 4)
  const { from, to } = ceilingSpots(length).find((pair) => sim.world.clear(pair.from.floor, pair.from, pair.to, EYE_STANDING))!
  sim.monster.arrive = () => undefined
  ada.status = 'hidden'
  for (let round = 0; round < 60; round++) {
    sim.monster.place(from, false)
    for (let time = 0; time < 1.2; time += STEP) sim.update(STEP)
    if (sim.monster.cling === CEILING_HEIGHT) break
    for (let time = 0; time < 7; time += STEP) sim.update(STEP)
  }
  expect(sim.monster.cling).toBe(CEILING_HEIGHT)
  sim.monster.body = { ...from }
  sim.monster.yaw = Math.PI / 2
  ada.status = 'active'
  ada.body = to
  ada.yaw = -Math.PI / 2
  sim.drain()
  return { sim, ada }
}

describe('crawling', () => {
  it('has no ceiling outside the building', () => {
    for (const floor of [REPLICA_FLOOR, SPACE_FLOOR]) expect(clingable({ floor, x: 55, z: 15.4 })).toBe(false)
  })

  it.each([1, 2, 3])('never happens to the man on night %i', (night) => {
    hiddenNight(3, night, ({ after, events }) => {
      if (after.form !== 'spider') expect(after.cling).toBe(-1)
      expect(events.some((event) => event.type === 'warp')).toBe(false)
    })
  })

  it.each([4, 5])('only uses normal ceilings, ducks through doors and leaves the bike on night %i', (night) => {
    let ceiling = 0
    let doorways = 0
    for (const seed of [1, 2, 3]) {
      hiddenNight(seed, night, ({ after }) => {
        if (after.form === 'spider') return
        expect(after.cling === -1 || (after.cling >= 0 && after.cling <= CEILING_HEIGHT)).toBe(true)
        if (after.cling < 0) return
        expect(after.riding).toBe(false)
        if (after.cling === 0) return
        expect(clingable(after)).toBe(true)
        if (after.cling === CEILING_HEIGHT) ceiling++
        if (doorAt(after) < 0) return
        doorways++
        expect(after.cling).toBeLessThan(HEAD_ROOM)
      })
    }
    expect(ceiling * STEP).toBeGreaterThan(20)
    expect(doorways).toBeGreaterThan(0)
  })

  it('drops onto the floor, scuttles and stands up when he notices someone close by', () => {
    const { sim } = aloft(5, 4)
    const heights: number[] = []
    let caught = -1
    let dropped = -1
    watch(sim, 6, ({ time, after, events }) => {
      if (dropped < 0 && after.cling < CEILING_HEIGHT) dropped = time
      if (events.some((event) => event.type === 'caught' || event.type === 'dragged')) caught = time
      if (caught < 0) heights.push(after.cling)
    })
    const falling = heights.filter((height) => height > 0 && height < CEILING_HEIGHT)
    expect(falling.length * STEP).toBeLessThanOrEqual(0.4)
    expect([...falling].sort((a, b) => b - a)).toEqual(falling)
    expect(heights).toContain(0)
    expect(caught - dropped).toBeGreaterThanOrEqual(1.45)
  })

  it('stalks from the ceiling while the player is further away', () => {
    const { sim, ada } = aloft(5, 9)
    const start = gap(sim.monster.body, ada.body)
    let dropAt = Infinity
    watch(sim, 8, ({ before, after }) => {
      if (before.cling === CEILING_HEIGHT && after.cling < CEILING_HEIGHT) dropAt = Math.min(dropAt, gap(before, ada.body))
    })
    expect(start).toBeGreaterThan(8)
    expect(dropAt).toBeLessThan(4.6)
  })

  it('falls down when a bottle hits him and lies there until the stun is over', () => {
    const { sim, ada } = aloft(5, 9)
    carry(ada, ['bottle'])
    sim.act('a', { type: 'throw', yaw: -Math.PI / 2, pitch: 0 })
    let hit = false
    let stunnedDown = 0
    watch(sim, 2.5, ({ after, events }) => {
      hit ||= events.some((event) => event.type === 'smash' && event.hit)
      if (!hit) return
      expect(after.state).toBe('stunned')
      if (after.cling === 0) stunnedDown++
    })
    expect(hit).toBe(true)
    expect(stunnedDown * STEP).toBeGreaterThan(1)
  })

  it('chases along the floor on the last night, and slips away over the ceiling', { timeout: 120_000 }, () => {
    let crawled = 0
    let slipped = 0
    for (let seed = 1; seed <= 30 && !(crawled && slipped); seed++) {
      const { sim, team } = createTeam(3, seed, 5)
      let chased = -Infinity
      let before = sim.monster.view()
      team.play(240, () => {
        const after = sim.monster.view()
        if (after.state === 'chase') chased = sim.time
        if (after.state === 'chase' && after.cling === 0) crawled++
        if (before.cling <= 0 && after.cling > 0 && sim.time - chased < 0.5) slipped++
        before = after
        return crawled > 0 && slipped > 0
      })
    }
    expect(crawled).toBeGreaterThan(0)
    expect(slipped).toBeGreaterThan(0)
  })
})

function warps(size: number, seed: number, night: number, seconds: number, each: (event: Body, before: MonsterView, sim: Simulation, time: number) => void) {
  const { sim, team } = createTeam(size, seed, night)
  let before = sim.monster.view()
  let seen = 0
  team.play(seconds, () => {
    for (const event of team.events.slice(seen)) if (event.type === 'warp') each(event, before, sim, sim.time)
    seen = team.events.length
    before = sim.monster.view()
    return false
  })
}

describe('warping', () => {
  it.each([4, 5])('lands out of sight, far from everyone and with a cooldown on night %i', { timeout: 120_000 }, (night) => {
    let count = 0
    for (let seed = 1; seed <= 10; seed++) {
      let last = -Infinity
      warps(2, seed, night, 360, (event, before, sim, time) => {
        count++
        expect(['chase', 'attack']).not.toContain(before.state)
        expect(gap(event, sim.monster.body)).toBeLessThan(0.5)
        expect(isWalkable(event)).toBe(true)
        expect(createRegion(sim.players.values().next().value!.body)(event)).toBe(true)
        for (const player of sim.standing()) {
          expect(Math.hypot(event.x - player.body.x, event.z - player.body.z)).toBeGreaterThan(9)
          expect(gap(event, player.body) < 45 && sim.world.clear(event.floor, player.body, event, EYE_STANDING)).toBe(false)
        }
        if (!['stalk', 'bolt'].includes(before.state)) expect(time - last).toBeGreaterThan(night === 5 ? 27 : 44)
        last = time
      })
    }
    expect(count).toBeGreaterThan(10)
  })

  it('never happens while a player is looking straight at him, and does once they look away', () => {
    const { from, to } = ceilingSpots(9).find((pair) => new Simulation(1).world.clear(pair.from.floor, pair.from, pair.to, EYE_STANDING))!
    const attempt = (yaw: number) => {
      const { sim, ada } = still(9, 5)
      sim.powered = true
      ada.status = 'hidden'
      ada.body = to
      ada.yaw = yaw
      sim.monster.arrive = () => undefined
      sim.monster.place(from, false)
      let count = 0
      for (let time = 0; time < 40; time += STEP) {
        if (count === 0) sim.monster.body = { ...from }
        sim.update(STEP)
        count += sim.drain().filter((event) => event.type === 'warp').length
      }
      return count
    }
    expect(attempt(-Math.PI / 2)).toBe(0)
    expect(attempt(Math.PI / 2)).toBeGreaterThan(0)
  })

  it.each([4, 5])('never catches anyone within a second and a half of a warp on night %i', { timeout: 120_000 }, (night) => {
    let catches = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, team } = createTeam(2, seed, night)
      let seen = 0
      let warped = -Infinity
      team.play(420, () => {
        for (const event of team.events.slice(seen)) {
          if (event.type === 'warp') warped = sim.time
          if (event.type !== 'caught') continue
          catches++
          expect(sim.time - warped).toBeGreaterThanOrEqual(1.4)
        }
        seen = team.events.length
        return false
      })
    }
    expect(catches).toBeGreaterThan(0)
  })
})

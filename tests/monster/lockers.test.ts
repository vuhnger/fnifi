import { describe, expect, it } from 'vitest'
import { EYE_STANDING, SURGEON } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import { isUnderground } from '../../shared/map/building.ts'
import { isInBliss } from '../../shared/map/bliss.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { findPath, isOpenOn, pathLength } from '../../shared/map/nav.ts'
import { type Body, gap } from '../../shared/map/world.ts'
import { getStepOut } from '../../shared/player/hiding.ts'
import { tick } from '../support/bot.ts'
import { SHARED_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { createTeam } from '../support/team.ts'

const seeds = Array.from({ length: 40 }, (_, index) => index + 1)
const offsets = Array.from({ length: 20 }, (_, index) => (index - 10) * 1.5)
const HIDDEN_SECONDS = 60
const NEAR = { from: 5, to: 13, walk: 20 }

type Pursuit = (sim: Simulation, player: Player, from: Body) => void

const loses: Pursuit = (sim, player, from) => {
  sim.surgeon.scheduleReturn(Infinity)
  sim.monster.place(from, false)
  sim.monster.alert(player)
  Object.assign(sim.monster, { unseen: 1.2 })
}

const hunts: Pursuit = (sim, player, from) => {
  sim.monster.arrive = () => undefined
  Object.assign(sim.surgeon, { body: from, state: 'hunt', target: player.id, switchIn: 60, since: 0 })
}

function hide(night: number, size: number, seed: number, pursue: Pursuit, isSeen = false) {
  const { sim } = createTeam(size, seed, night)
  const [player, ...friends] = sim.standing()
  for (const friend of friends) friend.body = { floor: 1, x: 53, z: 16 }
  sim.objectives.plan = []
  const usable = lockers.filter((locker) => locker.floor === 0 && isOpenOn(night, locker) && !isInBliss(locker) && !isUnderground(locker))
  const locker = usable[(seed * 7) % usable.length]
  player.body = getStepOut(locker)
  const from = offsets.flatMap((dx) => offsets.map((dz) => ({ floor: locker.floor, x: locker.x + dx, z: locker.z + dz }))).find((spot) => {
    const away = gap(spot, locker)
    if (away < NEAR.from || away > NEAR.to || !isOpenOn(night, spot) || sim.world.clear(spot.floor, spot, player.body, EYE_STANDING) !== isSeen) return false
    const path = findPath(spot, player.body)
    return path !== null && pathLength(path) < NEAR.walk
  })
  if (!from) return null
  pursue(sim, player, from)
  sim.act(player.id, { type: 'locker', id: locker.id })
  let isFound = false
  tick(sim, HIDDEN_SECONDS, () => (isFound ||= player.status !== 'hidden'))
  return isFound
}

function shareFound(...[night, size, pursue, isSeen]: [number, number, Pursuit, boolean?]) {
  const found = seeds.map((seed) => hide(night, size, seed, pursue, isSeen)).filter((isFound) => isFound !== null)
  expect(found.length).toBeGreaterThan(seeds.length / 2)
  return found.filter(Boolean).length / found.length
}

describe('a locker', { timeout: 120_000 }, () => {
  it.each<[string, number, number, Pursuit, number]>([
    ['Pantemannen in a team', SHARED_NIGHT - 1, 4, loses, 0.35],
    ['the Surgeon alone', SURGEON_NIGHT, 1, hunts, 0.5],
    ['the Surgeon in a team', SURGEON_NIGHT, 4, hunts, 0.4],
  ])('mostly keeps a player who hid unseen from %s', (_, night, size, pursue, most) => {
    expect(shareFound(night, size, pursue)).toBeLessThan(most)
  })

  it('does not keep a player the Surgeon saw going in', () => {
    expect(shareFound(SURGEON_NIGHT, 1, hunts, true)).toBeGreaterThan(0.8)
  })
})

describe('a noise', () => {
  const { sim } = createTeam(1, 1, 5)
  const listening = { floor: 0, x: 83, z: 15.4 }
  const source = { ...listening, x: listening.x - 8 }
  const wall = { floor: listening.floor, x1: listening.x - 4, z1: listening.z - 9, x2: listening.x - 4, z2: listening.z + 9 }
  const { surgeon, monster } = sim
  const loudness = { monster: 8 / sim.rules.hearing, surgeon: 8 / SURGEON.hearing }

  it.each([
    { listener: 'Pantemannen', shutters: [], times: 1.1, isHeard: true },
    { listener: 'Pantemannen', shutters: [wall], times: 1.1, isHeard: false },
    { listener: 'Pantemannen', shutters: [wall], times: 1.5, isHeard: true },
    { listener: 'the Surgeon', shutters: [], times: 1.1, isHeard: true },
    { listener: 'the Surgeon', shutters: [wall], times: 1.1, isHeard: false },
    { listener: 'the Surgeon', shutters: [wall], times: 1.5, isHeard: true },
  ])('$times times as loud as needed reaches $listener past $shutters.length walls: $isHeard', ({ listener, shutters, times, isHeard }) => {
    sim.world.shutters = shutters
    if (listener === 'the Surgeon') {
      Object.assign(surgeon, { body: { ...listening }, state: 'stalk' })
      surgeon.hear(source, loudness.surgeon * times)
      expect(surgeon.state).toBe(isHeard ? 'hunt' : 'stalk')
    } else {
      monster.place(listening, false)
      monster.hear(source, loudness.monster * times)
      expect(monster.state).toBe(isHeard ? 'investigate' : 'patrol')
    }
  })
})

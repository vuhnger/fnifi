import { describe, expect, it } from 'vitest'
import { type Opening, type Wall, doors, isUnderground, roomAt, listSides, walls } from '../../shared/map/building.ts'
import { isInBliss } from '../../shared/map/bliss.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { findPath, pathLength } from '../../shared/map/nav.ts'
import { type SurgeonWeapon, type TrapKind, surgeonWeapons } from '../../shared/game/state.ts'
import { DRONE, weaponRules } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import { createRng, shuffled } from '../../shared/common/rng.ts'
import { bearing, distance } from '../../shared/common/math.ts'
import { getStepOut } from '../../shared/player/hiding.ts'
import { type Body, canStand } from '../../shared/map/world.ts'
import { LOBBY } from '../support/places.ts'
import { findFirstNight } from '../support/nights.ts'
import { createTeam } from '../support/team.ts'

type Pair = { from: Body; to: Body }
const SHUTTER = { floor: LOBBY.floor, x1: LOBBY.x - 4, z1: LOBBY.z - 2, x2: LOBBY.x - 4, z2: LOBBY.z + 2 }
type Attack = (sim: Simulation, player: Player, from: Body) => void

const STEP = 0.01
const AWAY = 0.42
const ALONG = [0.2, 0.5, 0.8]
const SAMPLES = 120
const DETOUR = 5

const pairAcross = (opening: Opening): Pair => {
  const [from, to] = listSides(opening, AWAY)
  return { from, to }
}

function pairsAlong({ floor, x1, z1, x2, z2 }: Wall): Pair[] {
  const alongX = Math.abs(z1 - z2) < Math.abs(x1 - x2)
  return ALONG.map((share) => pairAcross({ floor, x: x1 + (x2 - x1) * share, z: z1 + (z2 - z1) * share, alongX, width: 0 }))
}

const isOccupiable = (body: Body) => canStand(body) && roomAt(body.floor, body.x, body.z) !== null && !isInBliss(body)
const isAbove = ({ from, to }: Pair) => !isUnderground(from) && !isUnderground(to)
const listPairs = (pairs: Pair[], isWanted = isAbove) => shuffled(createRng(1), pairs.filter((pair) => isOccupiable(pair.from) && isOccupiable(pair.to) && isWanted(pair))).slice(0, SAMPLES).flatMap(({ from, to }) => [{ from, to }, { from: to, to: from }])
const isStraight = ({ x1, z1, x2, z2 }: Wall) => x1 === x2 || z1 === z2
const across = (...kinds: Wall['kind'][]) => walls.filter((wall) => kinds.includes(wall.kind) && isStraight(wall)).flatMap(pairsAlong)

const barriers = {
  wall: listPairs(across('plaster', 'window')),
  'glass wall': listPairs(across('partition', 'glass', 'ribbon')),
  'closed door': listPairs(doors.filter(({ kind }) => kind !== 'double').map(pairAcross)),
  shutter: [{ from: { ...LOBBY, x: SHUTTER.x1 - AWAY }, to: { ...LOBBY, x: SHUTTER.x1 + AWAY } }],
  'closed glass door': listPairs(doors.filter(({ kind }) => kind === 'double').map(pairAcross)),
}

function stage(night: number) {
  const { sim } = createTeam(2, 1, night)
  const [player, friend] = sim.standing()
  friend.body = { floor: 1, x: 53, z: 16 }
  sim.monster.arrive = () => undefined
  sim.world.doorOpen.fill(false)
  sim.world.shutters = [SHUTTER]
  const attempt = ({ from, to }: Pair, attack: Attack) => {
    Object.assign(player, { body: { ...to }, status: 'active', taken: null, locker: null, bleed: 0, wounded: 0, drugged: 0, concussed: 0, sheltered: 0, light: true, battery: 1, bag: ['can'] })
    sim.phase = 'playing'
    sim.abduction.reset()
    attack(sim, player, { ...from })
    const { status, taken, wounded, drugged, bag } = player
    return !['active', 'hidden'].includes(status) || taken !== null || wounded > 0 || drugged > 0 || bag.length === 0
  }
  return { sim, player, attempt }
}

const seize = (form: 'man' | 'giant', riding: boolean): Attack => (sim, player, from) => {
  Object.assign(sim.monster, { shifter: { ...Object.create(Object.getPrototypeOf((sim.monster as unknown as { shifter: object }).shifter) as object) as object, form, breed: null }, body: from, yaw: bearing(from, player.body), state: 'chase', stateTime: 5, target: player.id, unseen: 0, grace: 0, riding, path: [], goal: null })
  ;(sim.monster as unknown as { touch: () => void }).touch()
}

const cut = (weapon: SurgeonWeapon): Attack => (sim, player, from) => {
  Object.assign(sim.surgeon, { body: from, yaw: bearing(from, player.body), state: 'attack', since: weaponRules[weapon].windUp, hasStruck: false, weapon, target: player.id, switchIn: 60, operation: null })
  sim.surgeon.update(STEP)
}

const spring = (kind: TrapKind, state: 'armed' | 'sprung'): Attack => (sim, player, from) => {
  sim.traps.reset()
  sim.traps.lay(from, bearing(from, player.body) + Math.PI / 2, kind, state)
  sim.traps.update(STEP)
}

const attacks: [string, number, Attack][] = [
  ['Pantemannen', 5, seize('man', false)],
  ['Pantemannen on his bike', 5, seize('man', true)],
  ['the giant', 5, seize('giant', false)],
  ...surgeonWeapons.map((weapon): [string, number, Attack] => [`the Surgeon's ${weapon}`, 6, cut(weapon)]),
  ['the drone', findFirstNight('drone'), (sim, player, from) => {
    Object.assign(sim.drone, { state: 'dive', body: from, target: player.id, yaw: bearing(from, player.body), battery: 9, since: DRONE.diveSeconds, unseen: 0 })
    sim.drone.update(STEP)
  }],
  ['the guard robot', findFirstNight('guardRobot'), (sim, player, from) => {
    Object.assign(sim.guardRobot, { state: 'approach', body: from, target: player.id, noticed: 5, shift: 60, lastSeen: { ...player.body } })
    ;(sim.guardRobot as unknown as { spared: Map<string, number> }).spared.clear()
    sim.guardRobot.update(STEP)
  }],
  ['a gas trap', 6, spring('gas', 'sprung')],
  ['a trip wire', 6, spring('wire', 'armed')],
  ['a possessed teammate', 4, (sim, player, from) => {
    if (!sim.possession.isActive) sim.possession.begin(sim.standing()[1], from)
    Object.assign(sim.possession, { state: 'hunt', body: from, yaw: bearing(from, player.body), target: player, left: 30, lastSeen: { ...player.body }, path: [], goal: null })
    sim.possession.update(STEP)
  }],
]

it('has pairs of places on both sides of every kind of barrier', () => {
  for (const [name, pairs] of Object.entries(barriers)) if (name !== 'shutter') expect(pairs.length, name).toBeGreaterThan(10)
})

describe.each(attacks)('%s', (_, night, attack) => {
  const { attempt } = stage(night)

  it('reaches a player who stands in the open', () => {
    expect(attempt({ from: LOBBY, to: { ...LOBBY, x: LOBBY.x + 0.7 } }, attack)).toBe(true)
  })

  it.each(Object.entries(barriers))('never reaches through a %s', (_, pairs) => {
    const hits = pairs.filter((pair) => attempt(pair, attack))
    expect(hits).toEqual([])
  })
})

describe('a figure below', () => {
  const { sim, player, attempt } = stage(2)
  const { depths } = sim as unknown as { depths: { haunts: Map<string, object>; update: (dt: number) => void } }
  const grab: Attack = (_, __, from) => {
    depths.haunts.set(player.id, { since: 0, untilFigure: 9, untilScare: 9, mercy: 0, blackLeft: 0, figures: [{ ...from, path: [], untilPath: 9, mood: 'chase', age: 0 }] })
    depths.update(STEP)
  }
  const isBelow = ({ from, to }: Pair) => isUnderground(from) && isUnderground(to)
  const pairs = listPairs([...across('plaster'), ...doors.map(pairAcross)], isBelow)
  const [open] = pairs

  it('reaches a player who stands in the open', () => {
    expect(attempt({ from: open.from, to: { ...open.from, x: open.from.x + 0.05 } }, grab)).toBe(true)
  })

  it('never reaches through a wall or a closed door', () => {
    expect(pairs.length).toBeGreaterThan(10)
    expect(pairs.filter((pair) => attempt(pair, grab))).toEqual([])
  })
})

describe('sight', () => {
  const { sim, player } = stage(5)

  it.each(['wall', 'closed door', 'shutter'] as const)('stops at a %s', (barrier) => {
    const seen = barriers[barrier].filter(({ from, to }) => {
      Object.assign(player, { body: { ...to }, light: true })
      Object.assign(sim.monster, { body: { ...from }, yaw: bearing(from, to), state: 'patrol' })
      return sim.monster.sees(player)
    })
    expect(seen).toEqual([])
  })
})

describe('a player in a locker', () => {
  const { sim, player, attempt } = stage(5)
  const offsets = Array.from({ length: 17 }, (_, index) => (index - 8) * 0.25)
  const doorPenalty = () => Infinity
  const behind = lockers.filter((locker) => !isInBliss(locker) && !isUnderground(locker)).flatMap((locker) => {
    const front = getStepOut(locker)
    const spots = offsets.flatMap((dx) => offsets.map((dz) => ({ floor: locker.floor, x: locker.x + dx, z: locker.z + dz })))
    const isApart = (spot: Body) => {
      const path = findPath(spot, front, { doorPenalty })
      return !path || pathLength(path) > DETOUR
    }
    return spots.filter((spot) => distance(spot, locker) < 1.8 && isWalkable(spot) && roomAt(spot.floor, spot.x, spot.z) !== roomAt(locker.floor, locker.x, locker.z) && isApart(spot)).map((from) => ({ from, to: front, locker: locker.id }))
  })

  it.each<[string, Attack]>([
    ['searches', (sim, _, from) => {
      Object.assign(sim.monster, { body: from, state: 'search', grace: 0, rng: () => 0 })
      ;(sim.monster as unknown as { checkLocker: () => void }).checkLocker()
    }],
    ['saw them hide', (sim, player, from) => {
      Object.assign(sim.monster, { body: from, state: 'chase', target: player.id, knownLocker: player.locker, grace: 0, goal: null, path: [] })
      ;(sim.monster as unknown as { pursue: (dt: number) => void }).pursue(STEP)
    }],
    ['was robbed', (sim, player, from) => {
      Object.assign(sim.monster, { body: from, state: 'chase', grace: 0, repathIn: 1, path: [] })
      ;(sim.monster as unknown as { fetch: (dt: number, spot: Body, thief: Player, seconds: number) => void }).fetch(STEP, player.body, player, 1)
    }],
    ['carries a saw', (sim, player, from) => {
      Object.assign(sim.surgeon, { knownHider: player.id })
      cut('saw')(sim, player, from)
    }],
  ])('is out of reach behind the wall of someone who %s', (_, attack) => {
    expect(behind.length).toBeGreaterThan(20)
    const hits = behind.filter(({ locker, ...pair }) => attempt(pair, (...given) => {
      Object.assign(player, { status: 'hidden', locker })
      attack(...given)
    }))
    expect(hits).toEqual([])
    expect(sim.phase).toBe('playing')
  })
})

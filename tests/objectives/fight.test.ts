import { describe, expect, it } from 'vitest'
import { EXIT, START } from '../../shared/map/building.ts'
import { type MonsterView, finaleStages } from '../../shared/game/state.ts'
import { BURN, CAVA, LURE_SECONDS, RAID, RETURN, STALK } from '../../shared/game/rules.ts'
import { nightOn } from '../../shared/game/nights.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { gap } from '../../shared/map/world.ts'
import { listSiteDoors, standAt } from '../../shared/objectives/sites.ts'
import { FIGHT_NIGHT, findNights } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'
import { unlockEntrance } from '../support/bot.ts'

const getStageIndex = (name: (typeof finaleStages.pantemannen)[number]) => finaleStages.pantemannen.indexOf(name)

function createFight(size: number, seed: number, stage = 0, night = FIGHT_NIGHT) {
  const { sim, team } = createTeam(size, seed, night)
  sim.layBottles()
  unlockEntrance(sim)
  sim.standing()[0].body = { ...EXIT }
  while (sim.finale!.view().stage < stage) sim.finale!.next()
  return { sim, team }
}

type Return = { from: MonsterView; to: MonsterView; away: number; nearest: number }

function collectReturns(sim: Simulation, play: (each: () => boolean) => void) {
  const returns: Return[] = []
  const seen: MonsterView[] = []
  const stage = sim.finale!.view().stage
  let from = sim.monster.view()
  let away = 0
  play(() => {
    if (sim.finale?.view().stage !== stage) return true
    const view = sim.monster.view()
    if (view.state === 'absent') away += 0.1
    else {
      if (away > 0) returns.push({ from, to: view, away, nearest: Math.min(...sim.standing().map(({ body }) => gap(body, view))) })
      away = 0
      from = view
    }
    seen.push(view)
    return false
  })
  return { returns, seen }
}

describe('the raids in the dark', () => {
  const fights = [1, 3, 7].flatMap((size) => [1, 2, 3, 4].map((seed) => {
    const { sim, team } = createFight(size, seed, getStageIndex('light'))
    return collectReturns(sim, (each) => team.play(300, each))
  }))
  const returns = fights.flatMap((fight) => fight.returns)

  it('bring him back as somebody else every time, until all three have come', { timeout: 60_000 }, () => {
    expect(returns.length).toBeGreaterThan(fights.length * 2)
    for (const { from, to } of returns) expect(to.form).not.toBe(from.form)
    expect(new Set(returns.map(({ to }) => to.form))).toEqual(new Set(['man', 'spider', 'giant']))
  })

  it('never use the same door twice in a row', () => {
    for (const { returns } of fights) {
      for (const [index, { to }] of returns.slice(1).entries()) expect(gap(to, returns[index].to)).toBeGreaterThan(1)
    }
  })

  it('start far enough away to react, and soon', () => {
    for (const { nearest, away } of returns) {
      expect(nearest).toBeGreaterThan(RETURN.range.nearest - 1)
      expect(away).toBeLessThan(RAID.hiddenSeconds.light[1] + RAID.patienceSeconds + 1)
    }
    expect(returns.filter(({ to }) => to.state === 'chase').length / returns.length).toBeGreaterThan(0.9)
  })

  it('keep him on the floor, where the lights reach him', () => {
    const hunts = fights.flatMap((fight) => fight.seen).filter(({ form, state }) => form === 'spider' && state === 'chase')
    expect(hunts.length).toBeGreaterThan(50)
    for (const { cling } of hunts) expect(cling).toBeLessThanOrEqual(0)
  })

  it.each([...findNights('pantemannen'), ...findNights('both')])('come on night %i too', (night) => {
    const found = [1, 2, 3, 4].flatMap((seed) => {
      const { sim, team } = nightOn(night).kind === 'both' ? createTeam(3, seed, night) : createFight(3, seed, getStageIndex('light'), night)
      return collectReturns(sim, (each) => team.play(300, each)).returns
    })
    expect(found.filter(({ to }) => to.state === 'chase').length).toBeGreaterThan(3)
    expect(new Set(found.map(({ to }) => to.form)).size).toBeGreaterThan(1)
  })

  it('go on when everybody hides', () => {
    const { sim } = createFight(2, 1, getStageIndex('light'))
    sim.capture = () => undefined
    sim.standing().forEach((player, index) => Object.assign(player, { status: 'hidden', locker: lockers[index].id, body: { ...lockers[index] } }))
    const found = collectReturns(sim, (each) => {
      for (let time = 0; time < 90 && !each(); time += 0.1) sim.update(0.1)
    })
    expect(found.returns.length).toBeGreaterThan(1)
  })

  it('begin with a flight from the lights as soon as they have burned him enough', () => {
    const { sim } = createFight(1, 1, getStageIndex('light'))
    const [player] = sim.standing()
    sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
    Object.assign(player, { body: { floor: 0, x: 92, z: 13 }, yaw: Math.PI, light: true, battery: 1 })
    while (sim.finale!.view().progress < 1 / BURN.rounds) sim.finale!.update(0.1)
    let time = 0
    for (; time < 10 && sim.monster.state !== 'absent'; time += 0.1) sim.update(0.1)
    expect(time).toBeLessThan(STALK.boltSeconds + 1)
  })
})

describe('the fight with Pantemannen', () => {
  const seeds = Array.from({ length: 40 }, (_, index) => index + 41)
  const cases = [
    ...teamSizes.map((size) => ({ size, idle: 0, outcome: 'ending' })),
    ...[1, 2, 3].map((size) => ({ size, idle: 0, outcome: 'lost' })),
    { size: 4, idle: 4, outcome: 'lost' },
  ]

  it.each(cases)('can reach $outcome with $size when $idle stand still', { timeout: 120_000 }, ({ size, idle, outcome }) => {
    const reaches = (seed: number) => {
      const { sim, team } = createFight(size, seed)
      for (const id of [...sim.players.keys()].slice(0, idle)) team.idle.add(id)
      team.play(500)
      return sim.phase === outcome
    }
    expect(seeds.some(reaches)).toBe(true)
  })

  it('needs two beams at once from a team and one from a lone player', () => {
    for (const { size, beams, burns } of [{ size: 1, beams: 1, burns: true }, { size: 2, beams: 1, burns: false }, { size: 2, beams: 2, burns: true }]) {
      const { sim } = createFight(size, 1, getStageIndex('light'))
      sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
      const players = sim.standing()
      players.forEach((player, index) => {
        player.body = { floor: 0, x: 92 + index * 0.6, z: 13 }
        Object.assign(player, { yaw: Math.PI, light: index < beams, battery: 1 })
      })
      sim.finale!.update(0.1)
      expect(sim.finale!.view().progress > 0, `${beams} of ${size}`).toBe(burns)
      expect(sim.monster.drag).toBeLessThan(1)
    }
    expect(BURN.beams).toBe(2)
  })

  it('loses ground to a bottle of cava, but not while he retreats or attacks', () => {
    for (const { state, gained } of [{ state: 'patrol', gained: CAVA.burn }, { state: 'retreat', gained: 0 }] as const) {
      const { sim } = createFight(1, 1, getStageIndex('light'))
      sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
      sim.standing()[0].light = false
      sim.monster.state = state
      sim.finale!.update(0.1)
      sim.finale!.hurt()
      expect(sim.finale!.view().progress, state).toBeCloseTo(gained)
    }
  })

  it('goes on to the next stage when a bottle of cava finishes the light', () => {
    const { sim } = createFight(1, 1, getStageIndex('light'))
    sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
    sim.finale!.update(0.1)
    for (let bottles = 0; bottles < 1 / CAVA.burn; bottles++) sim.finale!.hurt()
    const before = sim.finale!.view().stage
    sim.finale!.update(0.1)
    expect(sim.finale!.view().stage).not.toBe(before)
  })

  it('keeps a crank wound for good, and lets the phone ring as often as it takes', () => {
    const { sim } = createFight(3, 1, getStageIndex('cage'))
    while (sim.objectives.current?.kind !== 'cage') sim.finale!.update(0.1)
    sim.monster.arrive = () => undefined
    const [phone, crank] = sim.objectives.current.sites
    const [player, ...others] = sim.standing()
    for (const other of others) other.body = { ...START }
    const use = (site: typeof phone) => {
      player.body = standAt(site)
      sim.act(player.id, { type: 'hold', kind: 'objective', site: site.id })
      for (let time = 0; time < 3; time += 0.1) sim.objectives.current!.update(0.1)
      player.body = { ...START }
    }
    for (let times = 0; times < 2; times++) {
      use(phone)
      expect(phone.engaged).toBe(true)
      if (times === 0) use(crank)
      for (let time = 0; time < LURE_SECONDS; time += 0.1) sim.objectives.current!.update(0.1)
      expect([phone.engaged, crank.done]).toEqual([false, true])
    }
  })

  it.each(['downed', 'away'] as const)('never locks a %s player in the cell with him', (status) => {
    const { sim } = createFight(3, 1, getStageIndex('cage'))
    while (sim.objectives.current?.kind !== 'cage') sim.finale!.update(0.1)
    const [phone, ...cranks] = sim.objectives.current.sites
    const [fallen, ...others] = sim.standing()
    const isLocked = () => listSiteDoors(phone).every((door) => sim.world.doorLocked[door.id])
    const spring = () => {
      for (const crank of cranks) Object.assign(crank, { charge: 1, engaged: true, done: true })
      sim.monster.place(standAt(phone), false)
      sim.objectives.current!.update(0.05)
    }
    for (const other of others) other.body = { ...START }
    Object.assign(fallen, { status, body: standAt(phone), bleed: 60 })
    Object.assign(sim.objectives.current!, { ringing: LURE_SECONDS })
    spring()
    expect(isLocked()).toBe(false)
    fallen.body = { ...START }
    spring()
    expect(isLocked()).toBe(true)
  })
})

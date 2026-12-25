import { describe, expect, it } from 'vitest'
import { MACHINE, START } from '../../shared/map/building.ts'
import { finaleStages } from '../../shared/game/state.ts'
import { BURN, CAVA, LURE_SECONDS } from '../../shared/game/rules.ts'
import { doorsOf, standAt } from '../../shared/objectives/sites.ts'
import { teamOf, teamSizes } from '../support/team.ts'
import { carry } from '../support/bot.ts'

const stageOf = (name: (typeof finaleStages.pantemannen)[number]) => finaleStages.pantemannen.indexOf(name)

function fightOf(size: number, seed: number, stage = 0) {
  const { sim, team } = teamOf(size, seed, 5)
  sim.layBottles()
  sim.deposited = sim.quota - 1
  const [player] = sim.standing()
  carry(player, ['can'])
  player.body = { floor: MACHINE.floor, x: MACHINE.x + 1.2, z: MACHINE.z }
  sim.act(player.id, { type: 'hold', kind: 'machine' })
  while (!sim.finale) sim.update(0.1)
  while (sim.finale.view().stage < stage) sim.finale.next()
  return { sim, team }
}

describe('the fight with Pantemannen', () => {
  const seeds = Array.from({ length: 40 }, (_, index) => index + 1)
  const cases = [
    ...teamSizes.map((size) => ({ size, idle: 0, outcome: 'ending' })),
    ...[1, 2, 3].map((size) => ({ size, idle: 0, outcome: 'lost' })),
    { size: 4, idle: 4, outcome: 'lost' },
  ]

  it.each(cases)('can reach $outcome with $size when $idle stand still', { timeout: 120_000 }, ({ size, idle, outcome }) => {
    const reaches = (seed: number) => {
      const { sim, team } = fightOf(size, seed)
      for (const id of [...sim.players.keys()].slice(0, idle)) team.idle.add(id)
      team.play(500)
      return sim.phase === outcome
    }
    expect(seeds.some(reaches)).toBe(true)
  })

  it('needs two beams at once from a team and one from a lone player', () => {
    for (const { size, beams, burns } of [{ size: 1, beams: 1, burns: true }, { size: 2, beams: 1, burns: false }, { size: 2, beams: 2, burns: true }]) {
      const { sim } = fightOf(size, 1, stageOf('light'))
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
      const { sim } = fightOf(1, 1, stageOf('light'))
      sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
      sim.standing()[0].light = false
      sim.monster.state = state
      sim.finale!.update(0.1)
      sim.finale!.hurt()
      expect(sim.finale!.view().progress, state).toBeCloseTo(gained)
    }
  })

  it('goes on to the next stage when a bottle of cava finishes the light', () => {
    const { sim } = fightOf(1, 1, stageOf('light'))
    sim.monster.place({ floor: 0, x: 92, z: 8 }, false)
    sim.finale!.update(0.1)
    for (let bottles = 0; bottles < 1 / CAVA.burn; bottles++) sim.finale!.hurt()
    const before = sim.finale!.view().stage
    sim.finale!.update(0.1)
    expect(sim.finale!.view().stage).not.toBe(before)
  })

  it('keeps a crank wound for good, and lets the phone ring as often as it takes', () => {
    const { sim } = fightOf(3, 1, stageOf('cage'))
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
    const { sim } = fightOf(3, 1, stageOf('cage'))
    while (sim.objectives.current?.kind !== 'cage') sim.finale!.update(0.1)
    const [phone, ...cranks] = sim.objectives.current.sites
    const [fallen, ...others] = sim.standing()
    const isLocked = () => doorsOf(phone).every((door) => sim.world.doorLocked[door.id])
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

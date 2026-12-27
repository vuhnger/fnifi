import { describe, expect, it } from 'vitest'
import { Pacing, type Threat, isAlone } from '../../shared/game/pacing.ts'
import { createRng } from '../../shared/common/rng.ts'
import { SCARE } from '../../shared/game/rules.ts'
import { nightRules } from '../support/nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import { stageScare } from '../../shared/game/staging.ts'
import type { GameEvent, ScareKind } from '../../shared/game/state.ts'

type Scare = Extract<GameEvent, { type: 'scare' }>

const hall = { floor: 0 as const, x: 80, z: 15.5 }
const peaks: ScareKind[] = ['phantom', 'window', 'behind', 'ceiling', 'rush', 'uproar']
const isPeak = ({ kind }: Scare) => peaks.includes(kind)

function start(night: number, seed: number, names: string[]) {
  const sim = new Simulation(seed)
  for (const name of names) sim.addPlayer(name, name)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  sim.drain()
  const players = names.map((name) => sim.players.get(name)!)
  for (const player of players) Object.assign(player, { body: { ...hall }, yaw: -Math.PI / 2 })
  return { sim, players }
}

const stage = (kind: ScareKind, player: Player, sim: Simulation) => stageScare(kind, player, sim, createRng(1))

function listen(sim: Simulation, seconds: number) {
  const heard: (Scare & { at: number })[] = []
  for (let i = 0; i < seconds; i++) {
    sim.update(1)
    for (const event of sim.drain()) if (event.type === 'scare') heard.push({ ...event, at: sim.elapsed })
  }
  return heard
}

const stand = (player: Player, x: number) => (player.body = { ...hall, x })

describe('pacing', () => {
  const player = { id: 'a', body: hall }
  const threat = (hunted: string | null, away = 4): Threat => ({ ...hall, x: hall.x + away, hunted })
  const spend = (pacing: Pacing, seconds: number, from: Threat | null) => {
    for (let i = 0; i < seconds; i++) pacing.update(1, [player], from)
  }

  it('asks for a strong scare only after several quiet ones', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const pacing = new Pacing(createRng(seed))
      let quiet = 0
      while (!pacing.wantsPeak('a')) {
        pacing.record('a', false)
        quiet++
      }
      expect(quiet).toBeGreaterThanOrEqual(SCARE.buildup[0])
      expect(quiet).toBeLessThanOrEqual(SCARE.buildup[1])
    }
  })

  it('leaves a player alone after a strong scare until they have calmed down', () => {
    const pacing = new Pacing(createRng(1))
    pacing.record('a', true)
    spend(pacing, 20, null)
    expect(pacing.isReady('a')).toBe(false)
    spend(pacing, 20, null)
    expect(pacing.isReady('a')).toBe(true)
  })

  it('treats a hunt as the scare and gives rest after it', () => {
    const pacing = new Pacing(createRng(1))
    spend(pacing, SCARE.huntSeconds + 1, threat('a'))
    expect(pacing.isReady('a')).toBe(false)
    spend(pacing, SCARE.calmSeconds, null)
    expect(pacing.isReady('a')).toBe(true)
  })

  it('only wears on those the monster is close to', () => {
    const near = new Pacing(createRng(1))
    const far = new Pacing(createRng(1))
    spend(near, SCARE.threatSeconds + 1, threat(null))
    spend(far, SCARE.threatSeconds + 1, threat(null, SCARE.threatRange + 1))
    expect(near.isReady('a')).toBe(false)
    expect(far.isReady('a')).toBe(true)
  })

  it('counts a player as alone on another floor or out of earshot', () => {
    expect(isAlone(hall, [hall])).toBe(true)
    expect(isAlone(hall, [hall, { ...hall, x: hall.x + 3 }])).toBe(false)
    expect(isAlone(hall, [hall, { ...hall, floor: 1 }])).toBe(true)
    expect(isAlone(hall, [hall, { ...hall, x: hall.x + SCARE.company + 1 }])).toBe(true)
  })
})

describe('the director', () => {
  it('separates strong scares with quiet ones and a pause', () => {
    let strong = 0
    for (let seed = 1; seed <= 6; seed++) {
      const heard = listen(start(5, seed, ['a']).sim, 470)
      const at = heard.flatMap((scare, index) => (isPeak(scare) ? [index] : []))
      strong += at.length
      at.forEach((index, order) => {
        expect(index - (order > 0 ? at[order - 1] + 1 : 0)).toBeGreaterThanOrEqual(SCARE.buildup[0])
        const next = heard[index + 1]
        if (next) expect(next.at - heard[index].at).toBeGreaterThan(30)
      })
    }
    expect(strong).toBeGreaterThanOrEqual(6)
  })

  it('shows no figure on the first night, however long it lasts, and one on every night after it', () => {
    for (const night of [1, 2, 3, 4]) for (let seed = 1; seed <= 3; seed++) {
      const heard = listen(start(night, seed, ['a']).sim, 900)
      expect(heard.length).toBeGreaterThan(3)
      expect(heard.some(isPeak)).toBe(night > 1)
    }
  })

  it('goes quiet for a long while now and then, and nothing else goes wrong meanwhile', () => {
    let longest = 0
    let disturbed = 0
    for (let seed = 1; seed <= 4; seed++) {
      const { sim } = start(3, seed, ['a'])
      let quiet = 0
      for (let i = 0; i < 900; i++) {
        const wasQuiet = sim.director.isQuiet
        sim.update(1)
        const events = sim.drain()
        quiet = events.some(({ type }) => type === 'scare') ? 0 : quiet + 1
        longest = Math.max(longest, quiet)
        if (wasQuiet && sim.director.isQuiet && events.some(({ type }) => type === 'mishap')) disturbed++
      }
    }
    expect(longest).toBeGreaterThan(nightRules[2].scareGap[1])
    expect(disturbed).toBe(0)
  })

  it('goes for whoever has left the others', () => {
    const counts = new Map<string, number>()
    for (let seed = 1; seed <= 6; seed++) {
      const { sim, players } = start(3, seed, ['a', 'b', 'c'])
      stand(players[2], hall.x - 25)
      for (const { player } of listen(sim, 400)) counts.set(player, (counts.get(player) ?? 0) + 1)
    }
    expect(counts.get('c')).toBeGreaterThan(Math.max(counts.get('a')!, counts.get('b')!))
  })

  it('never puts a figure behind somebody who has company', () => {
    const { sim, players } = start(5, 2, ['a', 'b'])
    expect(stage('behind', players[0], sim)).toBeNull()
    stand(players[1], hall.x - 25)
    const place = stage('behind', players[0], sim)!
    const { x, z } = players[0].body
    expect((place.x - x) * Math.sin(players[0].yaw) + (place.z - z) * Math.cos(players[0].yaw)).toBeLessThan(-2)
  })

  it('slams only doors behind a player', () => {
    const { sim, players } = start(2, 1, ['a'])
    const [player] = players
    const door = sim.nearestOpenDoor(player.body, 3, 18)!
    const towards = Math.atan2(door.x - player.body.x, door.z - player.body.z)
    player.yaw = towards
    expect(stage('slam', player, sim)).toBeNull()
    expect(sim.world.doorOpen[door.id]).toBe(true)
    player.yaw = towards + Math.PI
    expect(stage('slam', player, sim)).toMatchObject({ ref: door.id })
    expect(sim.world.doorOpen[door.id]).toBe(false)
  })

  it('hangs figures from the ceiling only once the monster has learnt to climb', () => {
    const early = start(3, 1, ['a'])
    expect(stage('ceiling', early.players[0], early.sim)).toBeNull()
    const { sim, players } = start(4, 1, ['a'])
    expect(stage('ceiling', players[0], sim)).not.toBeNull()
  })

  it('roars once for everybody when most of the quota is in, and stays harder afterwards', () => {
    const { sim } = start(1, 4, ['a', 'b'])
    sim.monster.state = 'patrol'
    sim.monster.update = () => undefined
    sim.monster.body = { floor: 1, x: 10, z: 10 }
    expect(listen(sim, 60).some(({ kind }) => kind === 'uproar')).toBe(false)
    sim.deposited = Math.ceil(sim.quota * SCARE.escalateAt)
    const open = [...sim.world.doorOpen]
    const roars = listen(sim, 1)
    expect([...sim.world.doorOpen]).toEqual(open)
    const heard = [...roars, ...listen(sim, 300)]
    expect(heard.filter(({ kind }) => kind === 'uproar').map(({ player, floor }) => [player, floor])).toEqual([['a', 1], ['b', 1]])
    const gaps = heard.slice(2).map(({ at }, index, all) => (index > 0 ? at - all[index - 1].at : Infinity))
    expect(Math.min(...gaps)).toBeLessThan(nightRules[0].scareGap[0])
  })
})

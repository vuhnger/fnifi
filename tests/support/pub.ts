import { Simulation } from '../../shared/game/simulation.ts'
import { BEERS } from '../../shared/game/rules.ts'
import type { GameEvent, PubStage } from '../../shared/game/state.ts'
import { Beers } from '../../shared/objectives/beers.ts'
import { standAt } from '../../shared/objectives/sites.ts'
import type { Body } from '../../shared/map/world.ts'
import { PUB_NIGHT } from './nights.ts'

const STEP = 1 / 20

export const outside: Body = { floor: -1, x: 109.05, z: -0.6 }

export function openPub(size: number, seed = 1) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `Player${index}`)
  sim.startNight(PUB_NIGHT)
  sim.monster.arrive = () => undefined
  sim.objectives.plan = []
  if (!sim.objectives.launch('beers')) throw new Error('The pub is closed')
  sim.objectives.plan = []
  sim.drain()
  return { sim, beers: sim.objectives.current as Beers }
}

export const viewPub = (sim: Simulation) => sim.snapshot('p0').objective!.pub!

export function run(sim: Simulation, seconds: number, until: () => boolean = () => false, each: () => void = () => undefined) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds && !until() && sim.phase === 'playing'; time += STEP) {
    each()
    sim.update(STEP)
    events.push(...sim.drain())
  }
  return events
}

export function put(sim: Simulation, id: string, body: Body) {
  const player = sim.players.get(id)!
  player.body = { floor: body.floor, x: body.x, z: body.z }
  player.hold = null
}

export function lift(sim: Simulation, beers: Beers, id: string, index = Number(id.slice(1))) {
  const site = beers.sites[index]
  if (sim.players.get(id)!.hold) return
  put(sim, id, standAt(site))
  sim.act(id, { type: 'hold', kind: 'objective', site: site.id })
}

export function drink(sim: Simulation, beers: Beers, ids: readonly string[] = [...sim.players.keys()], seconds = 40) {
  const isDone = () => beers.stage !== 'drink' || ids.every((id) => viewPub(sim).beers[id] === BEERS.each)
  return run(sim, seconds, isDone, () => ids.filter((id) => (viewPub(sim).beers[id] ?? 0) < BEERS.each).forEach((id) => lift(sim, beers, id)))
}

export function reach(sim: Simulation, beers: Beers, stage: PubStage) {
  drink(sim, beers)
  return run(sim, 60, () => beers.stage === stage)
}

export function walk(sim: Simulation, id: string, pace: number, x: number, z: number, crouched = false) {
  const player = sim.players.get(id)!
  const { body } = player
  const length = Math.hypot(x - body.x, z - body.z)
  const step = Math.min(length, pace * STEP)
  if (length < 1e-3) return
  sim.applyInput(id, { floor: body.floor, x: body.x + ((x - body.x) / length) * step, z: body.z + ((z - body.z) / length) * step, yaw: 0, pitch: 0, crouched, height: 0, light: true })
}

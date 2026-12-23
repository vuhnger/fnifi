import { SHOUT } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import type { Body } from './world.ts'

export const shouts = ['come', 'danger', 'help', 'quiet'] as const
export type Shout = (typeof shouts)[number]

export const isShout = (word: string): word is Shout => shouts.some((shout) => shout === word)

export const isInEarshot = (from: Body, to: Body) => from.floor === to.floor && Math.hypot(from.x - to.x, from.z - to.z) < SHOUT.reach

export class Shouting {
  private readonly restedAt = new Map<string, number>()
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.restedAt.clear()
  }

  shout({ id, status, body }: Player, call: Shout) {
    const { sim, restedAt } = this
    if (status !== 'active' && status !== 'hidden' && status !== 'downed') return
    if (sim.time < (restedAt.get(id) ?? 0)) return
    restedAt.set(id, sim.time + SHOUT.restSeconds)
    sim.noise(body, SHOUT.noise[call])
    sim.emit({ type: 'shout', player: id, call, ...body })
  }
}

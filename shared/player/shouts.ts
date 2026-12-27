import { SHOUT } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type Body, gap } from '../map/world.ts'

export const shouts = ['come', 'danger', 'help', 'quiet'] as const
export type Shout = (typeof shouts)[number]
export const lures = ['come', 'help'] as const satisfies readonly Shout[]
export type Lure = (typeof lures)[number]

export const isShout = (word: string): word is Shout => shouts.some((shout) => shout === word)

export const isLure = (shout: Shout): shout is Lure => lures.some((lure) => lure === shout)

export const isInEarshot = (from: Body, to: Body) => gap(from, to) < SHOUT.reach

export class Shouting {
  private readonly restedAt = new Map<string, number>()
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.restedAt.clear()
  }

  shout(player: Player, call: Shout) {
    const { sim, restedAt } = this
    const { id, status, body } = player
    if (status !== 'active' && status !== 'hidden' && status !== 'downed') return
    if (sim.time < (restedAt.get(id) ?? 0)) return
    restedAt.set(id, sim.time + SHOUT.restSeconds)
    if (player.status !== 'downed') sim.objectives.current?.disturb(player)
    sim.noise(body, SHOUT.noise[call])
    sim.emit({ type: 'shout', player: id, call, ...body })
  }
}

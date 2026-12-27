import { type Rng, between, createRng } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { SACK } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import { isUnderground } from '../map/building.ts'
import type { Body } from '../map/world.ts'
import { chooseDumpster } from './dumpsters.ts'

export type SackEvent = { type: 'sack'; act: 'hinted' } | (Body & { type: 'sack'; act: 'clinked' })

export class Sacks {
  private readonly sim: Simulation
  private rng: Rng = createRng(0)
  private hintIn = Infinity
  private clinkIn = 0

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.hintIn = Infinity
  }

  stock(seed: number) {
    const { night } = this.sim
    if (!hasDanger(night, 'sacks')) return
    this.rng = createRng(seed)
    this.hintIn = SACK.announceSeconds
    this.hide()
  }

  hide(from?: Body) {
    this.sim.supplies.lay('sack', chooseDumpster(this.rng, from ? [from] : [], SACK.apart))
  }

  update(dt: number) {
    this.hintIn -= dt
    if (this.hintIn <= 0) {
      this.hintIn = Infinity
      this.sim.emit({ type: 'sack', act: 'hinted' })
    }
    this.clinkIn -= dt
    if (this.clinkIn > 0) return
    this.clinkIn = between(this.rng, SACK.clinkSeconds.least, SACK.clinkSeconds.most)
    if (![...this.sim.players.values()].some(({ body }) => isUnderground(body))) return
    for (const { kind, floor, x, z } of this.sim.supplies.items) if (kind === 'sack' && isUnderground({ floor, x, z })) this.sim.emit({ type: 'sack', act: 'clinked', floor, x, z })
  }
}

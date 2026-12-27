import { distance } from '../common/math.ts'
import { hasDanger } from '../game/nights.ts'
import { MIMIC } from '../game/rules.ts'
import { type Rng, between, createRng, pick } from '../common/rng.ts'
import { isInEarshot, lures } from '../player/shouts.ts'
import type { Simulation } from '../game/simulation.ts'

export class Mimic {
  private readonly rng: Rng
  private readonly sim: Simulation
  private untilCall = 0

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
    this.reset()
  }

  reset() {
    this.untilCall = between(this.rng, MIMIC.restSeconds.least, MIMIC.restSeconds.most)
  }

  update(dt: number) {
    const { night, finale, monster, hasTruce } = this.sim
    if (!hasDanger(night, 'mimic') || finale || hasTruce || (monster.state !== 'patrol' && monster.state !== 'idle')) return
    this.untilCall -= dt
    if (this.untilCall > 0) return
    const player = this.chooseVoice()
    if (!player) return
    this.sim.emit({ type: 'mimic', player, call: pick(this.rng, lures), ...monster.body })
    this.reset()
  }

  private chooseVoice() {
    const { body } = this.sim.monster
    const players = this.sim.standing()
    const listeners = players.filter((player) => isInEarshot(body, player.body))
    if (listeners.length === 0 || listeners.some((player) => distance(body, player.body) < MIMIC.nearest)) return null
    const absent = players.filter((player) => !listeners.includes(player))
    return absent.length > 0 ? pick(this.rng, absent).id : null
  }
}

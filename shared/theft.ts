import { type Rng, pick } from './rng.ts'
import { BAG_SIZE, REACH, THEFT, bottleKinds } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import { isUnharmed } from './state.ts'
import { gap } from './walker.ts'

export class Theft {
  isLooted = false
  private thief: string | null = null
  private sinceTaken = 0
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.isLooted = false
    this.thief = null
  }

  accepts(player: Player) {
    const { monster, finale } = this.sim
    return !finale && !this.isLooted && monster.state !== 'absent' && !monster.riding && player.bag.length < BAG_SIZE && gap(player.body, monster.bike) <= REACH
  }

  rob(player: Player) {
    if (!this.accepts(player)) return
    const count = Math.min(THEFT.bottles, BAG_SIZE - player.bag.length)
    for (let i = 0; i < count; i++) player.bag.push(pick(this.rng, bottleKinds))
    this.isLooted = true
    this.thief = player.id
    this.sinceTaken = 0
    this.sim.monster.hunt(player)
    this.sim.emit({ type: 'theft', act: 'taken', player: player.id })
  }

  update(dt: number) {
    const { monster } = this.sim
    if (this.isLooted && monster.riding && !monster.isBikeWatched()) this.isLooted = false
    if (this.thief !== null) this.punish(this.thief, dt)
  }

  private punish(thief: string, dt: number) {
    const player = this.sim.players.get(thief)
    if (this.sim.finale || !player || !isUnharmed(player)) return this.end()
    const before = this.sinceTaken
    this.sinceTaken += dt
    if (before < THEFT.silenceSeconds && this.sinceTaken >= THEFT.silenceSeconds) this.sim.emit({ type: 'theft', act: 'scream', player: thief })
    if (this.sinceTaken < THEFT.silenceSeconds + THEFT.limitSeconds) return
    this.end()
    this.sim.emit({ type: 'theft', act: 'calm', player: thief })
  }

  private end() {
    this.thief = null
    this.sim.monster.abandonHunt()
  }
}

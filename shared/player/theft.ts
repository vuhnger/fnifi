import { type Rng, pick } from '../common/rng.ts'
import { REACH, THEFT, bottleKinds, hasRoom } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type MonsterView, type PlayerView, type Snapshot, isUnharmed } from '../game/state.ts'
import { gap } from '../map/world.ts'
import { stow } from './deliveries.ts'

type Scene = { bike: Pick<Snapshot['bike'], 'isLooted'>; monster: Pick<MonsterView, 'state' | 'riding'>; finale?: unknown }

export const canLoot = ({ bag }: Pick<PlayerView, 'bag'>, { bike, monster, finale }: Scene) => !finale && !bike.isLooted && monster.state !== 'absent' && !monster.riding && hasRoom(bag, 'bottle')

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
    return canLoot(player, { bike: this, monster, finale }) && gap(player.body, monster.bike) <= REACH
  }

  rob(player: Player) {
    if (!this.accepts(player)) return
    for (let i = 0; i < THEFT.bottles && hasRoom(player.bag, 'bottle'); i++) stow(player, this.sim.supplies.address(pick(this.rng, bottleKinds), player.body))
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

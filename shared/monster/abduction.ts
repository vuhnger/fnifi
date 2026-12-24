import { bearing, distance } from '../common/math.ts'
import { type Rng, createRng } from '../common/rng.ts'
import { CONCUSSED_SECONDS, DRAG, SHELTER_SECONDS, SURGEON_NIGHT } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { Body } from '../map/world.ts'

const VICTIM_RADIUS = 0.2

export class Abduction {
  private victim: Player | null = null
  private blackLeft = 0
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
  }

  reset() {
    this.victim = null
  }

  begin(player: Player) {
    if (this.victim || player.held || player.concussed > 0 || this.sim.finale || this.sim.night === SURGEON_NIGHT) return false
    if (this.rng() >= DRAG.chance) return false
    this.victim = player
    this.sim.release(player)
    player.taken = 'dragged'
    this.sim.emit({ type: 'dragged', player: player.id })
    return true
  }

  update(dt: number) {
    const { victim } = this
    if (!victim) return
    if (victim.status !== 'active') return this.letGo(victim)
    victim.sheltered = SHELTER_SECONDS
    if (victim.taken === 'dragged') {
      if (this.sim.monster.state === 'drag') this.pull(victim, this.sim.monster.body)
      else this.letGo(victim)
      return
    }
    this.blackLeft -= dt
    if (this.blackLeft > 0) return
    victim.concussed = CONCUSSED_SECONDS
    this.letGo(victim)
    this.sim.emit({ type: 'woke', player: victim.id })
  }

  strike(spot: Body | null) {
    if (!this.victim) return
    this.sim.emit({ type: 'struck', player: this.victim.id })
    if (spot) this.victim.body = { ...spot }
    this.victim.taken = 'out'
    this.blackLeft = DRAG.blackSeconds
  }

  private letGo(player: Player) {
    player.taken = null
    this.victim = null
  }

  private pull(player: Player, hauler: Body) {
    if (player.body.floor !== hauler.floor) player.body = { ...hauler }
    const slack = distance(player.body, hauler) - DRAG.reach
    if (slack <= 0) return
    const heading = bearing(player.body, hauler)
    const moved = this.sim.world.move(player.body, Math.sin(heading) * slack, Math.cos(heading) * slack, VICTIM_RADIUS)
    player.body = distance(moved, hauler) > DRAG.reach * 1.5 ? { ...hauler } : moved
  }
}

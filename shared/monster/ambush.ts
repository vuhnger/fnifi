import { angleOff, bearing, closest } from '../common/math.ts'
import { type Rng, between } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { AMBUSH } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { walkableLine } from '../map/grid.ts'
import { gap } from '../map/world.ts'
import { type Entrance, entrancesAround } from './entrances.ts'
import { isCatchable } from './stench.ts'

export class Ambush {
  private trap: Entrance | null = null
  private wait = 0
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.trap = null
    this.wait = between(this.rng, ...AMBUSH.firstSeconds)
  }

  update(dt: number) {
    const { night, finale, monster } = this.sim
    if (!hasDanger(night, 'ambush') || finale || monster.state === 'absent') return
    this.wait -= dt
    if (this.trap) this.lurk(this.trap)
    else if (this.wait <= 0) this.prepare()
  }

  private lurk({ door, doorstep, hideout }: Entrance) {
    const { monster, world } = this.sim
    if (!monster.isPeering) return this.finish()
    const prey = this.prey().find(({ body }) => gap(body, door) < AMBUSH.burstDistance && [doorstep, hideout].some((spot) => world.canTouch(body, spot)))
    if (prey) {
      this.sim.setDoor(door.id, true, true)
      monster.burst(prey)
      this.finish()
    } else if (this.wait <= 0 || world.doorOpen[door.id]) {
      monster.retreat()
      this.finish()
    }
  }

  private finish() {
    this.trap = null
    this.wait = between(this.rng, ...AMBUSH.restSeconds)
  }

  private prepare() {
    this.wait = AMBUSH.retrySeconds
    const { monster } = this.sim
    if (monster.menace > AMBUSH.mostMenace || !monster.canPeer() || !monster.isUnseenAt(monster.body, this.sim.standing())) return
    this.trap = this.prey().filter(({ speed }) => speed > AMBUSH.pace).map((player) => this.trapFor(player)).find((trap) => trap !== null) ?? null
    if (!this.trap) return
    const { door, hideout } = this.trap
    monster.peer(hideout, bearing(hideout, door))
    this.wait = AMBUSH.patienceSeconds
  }

  private prey() {
    return this.sim.standing().filter((player) => isCatchable(player) && this.sim.turns.allows('monster', player))
  }

  private trapFor({ body, yaw }: Player): Entrance | null {
    const { monster, world } = this.sim
    const traps = entrancesAround(this.sim, monster, body, AMBUSH.range)
      .filter(({ door, doorstep }) => !world.doorOpen[door.id] && angleOff(body, yaw, door) < AMBUSH.cone && walkableLine(body.floor, body, doorstep))
    return closest(traps, ({ door }) => angleOff(body, yaw, door))
  }
}

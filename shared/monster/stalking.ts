import { angleOff, closest } from '../common/math.ts'
import { type Rng, between } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { EYE_STANDING, STALK } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { gap } from '../map/world.ts'
import { isCatchable } from './stench.ts'

export class Stalking {
  private prey: Player | null = null
  private wait = 0
  private followed = 0
  private seen = 0
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.prey = null
    this.wait = between(this.rng, ...STALK.firstSeconds)
  }

  update(dt: number) {
    const { night, finale, monster, hasTruce } = this.sim
    if (this.prey) return this.shadow(dt, this.prey)
    if (!hasDanger(night, 'stalker') || finale || hasTruce || monster.state === 'absent') return
    this.wait -= dt
    if (this.wait <= 0) this.begin()
  }

  private begin() {
    this.wait = STALK.retrySeconds
    const { monster } = this.sim
    if (!monster.canPeer() || this.isSeen()) return
    const prey = closest(this.unaware(), ({ body }) => gap(body, monster.body))
    if (!prey || !monster.tail(prey, STALK.distance.first)) return
    this.prey = prey
    this.followed = this.seen = 0
  }

  private shadow(dt: number, prey: Player) {
    const { finale, monster, players, world } = this.sim
    if (monster.state !== 'stalk') return this.finish()
    if (finale || players.get(prey.id) !== prey || !this.mayTake(prey) || this.followed > STALK.seconds) {
      monster.retreat()
      return this.finish()
    }
    this.followed += dt
    this.seen = this.isSeen() ? this.seen + dt : 0
    if (this.seen >= STALK.seenSeconds) return this.flee()
    if (this.seen > 0) return monster.freeze()
    if (gap(monster.body, prey.body) < STALK.strikeDistance && world.canTouch(monster.body, prey.body)) {
      monster.burst(prey)
      return this.finish()
    }
    const { first, last } = STALK.distance
    if (!monster.tail(prey, first + (last - first) * Math.min(1, this.followed / STALK.creepSeconds))) this.finish()
  }

  private flee() {
    const { monster } = this.sim
    const { body } = monster
    const act = this.rng() < STALK.vanishChance || !monster.bolt() ? 'vanished' : 'bolted'
    if (act === 'vanished') monster.disappear()
    this.sim.emit({ type: 'stalker', act, floor: body.floor, x: body.x, z: body.z })
    this.finish()
  }

  private finish() {
    this.prey = null
    this.wait = between(this.rng, ...STALK.restSeconds)
  }

  private mayTake(player: Player) {
    return isCatchable(player) && !player.taken && this.sim.turns.allows('monster', player)
  }

  private unaware() {
    const { body } = this.sim.monster
    return this.sim.standing().filter((player) => this.mayTake(player) && gap(player.body, body) > STALK.range.nearest && gap(player.body, body) < STALK.range.farthest)
  }

  private isSeen() {
    const { monster: { body }, powered, world } = this.sim
    return this.sim.standing().some((player) => {
      const sight = powered || this.sim.isLit(player) ? STALK.sight.lit : STALK.sight.dark
      return player.status === 'active' && gap(player.body, body) < sight && angleOff(player.body, player.yaw, body) < STALK.cone && world.clear(body.floor, player.body, body, EYE_STANDING)
    })
  }
}

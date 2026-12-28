import { Objective, type Setting, type Site, doorwaysClear, getTimeLimit, presentBodies } from './objective.ts'
import type { Player } from '../game/simulation.ts'
import { isSolo, placeNear } from './placement.ts'
import { type Cut, type Side, chooseCut } from './shutters.ts'
import { type Placement, standAt } from './sites.ts'

const SPLIT_SECONDS = 120
const CRANK_SECONDS = 5

class ShutterDrop extends Objective {
  readonly kind = 'shutter'
  private readonly cut: Cut
  private shutters: 'waiting' | 'down' | 'raised' = 'waiting'
  private spread = 0

  constructor(setting: Setting, sites: readonly Placement[], cut: Cut) {
    super(setting, sites, sites.map(() => CRANK_SECONDS), getTimeLimit(setting.sim, sites))
    this.cut = cut
  }

  protected permits(player: Player, site: Site) {
    return this.shutters !== 'down' || this.cut.sideOf(player.body) === this.getSide(site)
  }

  protected apart() {
    return this.shutters === 'down' && this.occupied().length === 2
  }

  private getSide(site: Site): Side {
    return this.sites.indexOf(site) === 0 ? 0 : 1
  }

  private occupied() {
    const sides = new Set(this.sim.standing().map((player) => this.cut.sideOf(player.body)))
    return this.sites.filter((site) => sides.has(this.getSide(site)))
  }

  protected advance(dt: number) {
    const downed = [...this.sim.players.values()].some((player) => player.status === 'downed')
    if (this.shutters === 'waiting') this.wait(dt, !downed)
    else if (downed) this.raise()
    const needed = this.shutters === 'down' ? this.occupied() : this.sites
    if (needed.length > 0 && needed.every((site) => site.done)) this.outcome = 'completed'
  }

  private wait(dt: number, isUnharmed: boolean) {
    const isSpread = isUnharmed && this.occupied().length === Math.min(2, this.sim.standing().length)
    this.spread = isSpread ? this.spread + dt : 0
    if (this.spread >= (isSolo(this.sim) ? 4 : 2) && this.clear()) this.drop()
  }

  private clear() {
    const line = ({ floor, x1 }: { floor: number; x1: number }) => presentBodies(this.sim).every((body) => body.floor !== floor || Math.abs(body.x - x1) > 1)
    return this.cut.shutters.every(line) && doorwaysClear(presentBodies(this.sim), this.cut.doors)
  }

  private drop() {
    this.shutters = 'down'
    this.left = Math.max(this.left, SPLIT_SECONDS)
    this.limit = Math.max(this.limit, this.left)
    this.sim.lockDoors(this.cut.doors, true)
    this.sim.setShutters(this.cut.shutters)
    this.rattle(true)
  }

  private raise() {
    if (this.shutters !== 'down') return
    this.shutters = 'raised'
    this.sim.setShutters([])
    this.sim.lockDoors(this.cut.doors, false)
    this.rattle(false)
  }

  private rattle(down: boolean) {
    for (const { floor, x1, z1, z2 } of this.cut.shutters) this.sim.emit({ type: 'shutter', down, floor, x: x1, z: (z1 + z2) / 2 })
  }

  cleanup() {
    this.raise()
  }
}

export function launchShutterDrop(setting: Setting) {
  const cut = chooseCut(setting.rng, setting.sim.locks)
  if (!cut) return null
  const on = (side: Side) => placeNear(setting, 'crank', (mount) => cut.sideOf(standAt(mount)) === side && Math.min(...cut.shutters.map(({ x1 }) => Math.abs(mount.x - x1))) > 6)
  const west = on(0)
  const east = on(1)
  return west && east && new ShutterDrop(setting, [west, east], cut)
}

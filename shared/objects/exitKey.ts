import { type Rng, createRng } from '../common/rng.ts'
import { EXIT_KEY, isBottleNight } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { isUnderground } from '../map/building.ts'
import { hotTub } from '../map/furniture/furniture.ts'
import { chooseDumpster } from './dumpsters.ts'

const FLOAT_HEIGHT = 0.68
const DUMPSTER_WIDTH = 2
export const TUB_KEY = { floor: hotTub.floor, x: hotTub.x + 0.45, y: FLOAT_HEIGHT, z: hotTub.z }

export function keyPlaceOn(night: number) {
  if (night < EXIT_KEY.fromNight || !isBottleNight(night)) return null
  return night < EXIT_KEY.inTubFrom ? 'dumpster' : 'tub'
}

export class ExitKey {
  private isTurned = false
  private rng: Rng = createRng(0)
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  get isLocked() {
    return keyPlaceOn(this.sim.night) !== null && !this.isTurned
  }

  reset(seed: number) {
    this.isTurned = false
    this.rng = createRng(seed)
  }

  offer() {
    if (!this.isLocked) return
    this.sim.supplies.lay('key', keyPlaceOn(this.sim.night) === 'tub' ? TUB_KEY : chooseDumpster(this.rng, this.sim.supplies.items.filter(isUnderground), DUMPSTER_WIDTH))
    this.sim.monster.sate()
    this.sim.mercy = false
  }

  turn(player: Player) {
    if (!player.bag.includes('key')) return false
    player.bag = player.bag.filter((kind) => kind !== 'key')
    this.isTurned = true
    this.sim.emit({ type: 'key', player: player.id })
    return true
  }
}

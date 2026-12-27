import { Apparition } from './apparition.ts'
import { type Floor, roomAt } from '../map/building.ts'
import { closest, distance } from '../common/math.ts'
import type { OddityEvent, OddityPlayer } from './oddity.ts'
import { LOOK_EVERY, type Surroundings, isFacing } from './oddityBehaviours.ts'
import { between } from '../common/rng.ts'
import { POND } from '../game/rules.ts'
import type { Point } from '../map/world.ts'

export type PondView = { spot: number; watching: string | null }

export const pondSpots: readonly Point[] = [
  { x: 131, z: -18.5 },
  { x: 128.2, z: -15 },
  { x: 130.4, z: -12.5 },
  { x: 129.4, z: -10.4 },
  { x: 124, z: -8.5 },
  { x: 119.6, z: -6.6 },
]

type Route = { floor: Floor; spots: readonly number[]; hasCompany: (player: OddityPlayer) => boolean }

const CANTEEN: Route = {
  floor: 0,
  spots: [0, 1, 2, 3],
  hasCompany: (player) => player.floor === 0 && distance(player, pondSpots[3]) < POND.near,
}
const ESCAPE: Route = {
  floor: -1,
  spots: [0, 1, 4, 5],
  hasCompany: (player) => player.floor === -1 && roomAt(-1, player.x, player.z)?.id === 'escape',
}

export class Pond extends Apparition {
  private wait: number
  private route = CANTEEN
  private step = 0
  private isUp = false
  private watching: string | null = null
  private seen = 0
  private unseen = 0

  constructor(seed: number, world: Surroundings, emit: (event: OddityEvent) => void) {
    super(seed, world, emit)
    this.wait = between(this.rng, ...POND.wait)
  }

  update(dt: number, players: readonly OddityPlayer[]) {
    this.wait -= dt
    if (!this.isLookDue(dt)) return
    if (this.isUp) this.stare(players)
    else if (this.wait <= 0) this.arrive(players)
  }

  view(): PondView | null {
    return this.isUp ? { spot: this.route.spots[this.step], watching: this.watching } : null
  }

  private arrive(players: readonly OddityPlayer[]) {
    const route = [CANTEEN, ESCAPE].find(({ hasCompany }) => players.some(hasCompany))
    if (!route) return
    this.route = route
    if (!this.findWatcher(players, this.step)) this.surface()
  }

  private stare(players: readonly OddityPlayer[]) {
    const watcher = this.findWatcher(players, this.step)
    if (watcher) {
      this.watching = watcher.id
      this.seen += LOOK_EVERY
      this.unseen = 0
      return
    }
    this.unseen += LOOK_EVERY
    if (this.seen >= POND.seen) this.approach(players)
    else if (this.unseen >= POND.patience) this.sink()
  }

  private approach(players: readonly OddityPlayer[]) {
    if (this.unseen < POND.unseen) return
    if (this.step === this.route.spots.length - 1) {
      this.step = 0
      this.sink()
    } else if (!this.findWatcher(players, this.step + 1)) {
      this.step++
      this.surface()
    }
  }

  private surface() {
    this.isUp = true
    this.watching = null
    this.seen = 0
    this.unseen = 0
    this.emit({ type: 'oddity', kind: 'pond', cue: 'pond-rise', floor: this.route.floor, ...pondSpots[this.route.spots[this.step]] })
  }

  private sink() {
    this.isUp = false
    this.wait = between(this.rng, ...POND.wait)
  }

  private findWatcher(players: readonly OddityPlayer[], step: number) {
    const point = pondSpots[this.route.spots[step]]
    const watchers = players.filter((player) => isFacing(this.world, player, { ...point, floor: player.floor }, POND.sight, POND.cone))
    return closest(watchers, (player) => distance(player, point))
  }
}

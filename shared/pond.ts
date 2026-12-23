import { distance } from './math.ts'
import type { OddityEvent, OddityPlayer } from './oddity.ts'
import { LOOK_EVERY, type Surroundings, isFacing } from './oddityBehaviours.ts'
import { type Rng, between, createRng } from './rng.ts'
import { POND } from './rules.ts'
import type { Point } from './world.ts'

export type PondView = { spot: number; watching: string | null }

export const pondSpots: readonly Point[] = [
  { x: 131, z: -18.5 },
  { x: 128.2, z: -13 },
  { x: 130.4, z: -8.2 },
  { x: 129.4, z: -2.4 },
]

export class Pond {
  private readonly rng: Rng
  private readonly world: Surroundings
  private readonly emit: (event: OddityEvent) => void
  private wait: number
  private untilLook = 0
  private spot = 0
  private isUp = false
  private watching: string | null = null
  private seen = 0
  private unseen = 0

  constructor(seed: number, world: Surroundings, emit: (event: OddityEvent) => void) {
    this.world = world
    this.emit = emit
    this.rng = createRng(seed)
    this.wait = between(this.rng, ...POND.wait)
  }

  update(dt: number, players: readonly OddityPlayer[]) {
    this.wait -= dt
    this.untilLook -= dt
    if (this.untilLook > 0) return
    this.untilLook += LOOK_EVERY
    if (this.isUp) this.stare(players)
    else if (this.wait <= 0 && this.hasCompany(players) && !this.findWatcher(players, this.spot)) this.surface()
  }

  view(): PondView | null {
    return this.isUp ? { spot: this.spot, watching: this.watching } : null
  }

  private stare(players: readonly OddityPlayer[]) {
    const watcher = this.findWatcher(players, this.spot)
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
    if (this.spot === pondSpots.length - 1) {
      this.spot = 0
      this.sink()
    } else if (!this.findWatcher(players, this.spot + 1)) {
      this.spot++
      this.surface()
    }
  }

  private surface() {
    this.isUp = true
    this.watching = null
    this.seen = 0
    this.unseen = 0
    this.emit({ type: 'oddity', kind: 'pond', cue: 'pond-rise', floor: 0, ...pondSpots[this.spot] })
  }

  private sink() {
    this.isUp = false
    this.wait = between(this.rng, ...POND.wait)
  }

  private hasCompany(players: readonly OddityPlayer[]) {
    return players.some((player) => player.floor === 0 && distance(player, pondSpots[pondSpots.length - 1]) < POND.near)
  }

  private findWatcher(players: readonly OddityPlayer[], spot: number) {
    const point = pondSpots[spot]
    return players
      .filter((player) => player.floor >= 0 && isFacing(this.world, player, { ...point, floor: player.floor }, POND.sight, POND.cone))
      .sort((a, b) => distance(a, point) - distance(b, point))
      .at(0)
  }
}

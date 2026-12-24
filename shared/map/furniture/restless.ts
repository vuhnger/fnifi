import type { Floor } from '../building.ts'
import { Glimpse, isLookingAt, type Watcher } from '../../oddities/glimpse.ts'
import type { Point } from '../world.ts'

export type RestlessThing = { floor: Floor; sight?: number; pointsAt(turned: number): readonly Point[] }

export class Restless {
  turned: number
  private readonly thing: RestlessThing
  private readonly most: number
  private readonly glimpse = new Glimpse()

  constructor(thing: RestlessThing, turned: number, most: number) {
    this.thing = thing
    this.turned = turned
    this.most = most
  }

  update(dt: number, watchers: readonly Watcher[]) {
    const { floor, sight } = this.thing
    const points = this.thing.pointsAt(this.turned)
    const isWatched = watchers.some((watcher) => points.some((point) => isLookingAt(watcher, floor, point, sight)))
    if (!this.glimpse.hasTurnedAway(dt, isWatched) || this.turned >= this.most) return
    this.turned++
    this.glimpse.forget()
  }
}

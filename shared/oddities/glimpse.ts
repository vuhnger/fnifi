import { bearing, distance, wrapAngle } from '../common/math.ts'
import type { Body, Point } from '../map/world.ts'

export type Watcher = Body & { yaw: number }

const SIGHT = 16
const SIGHT_CONE = 1.15
const LOOK_SECONDS = 1
const AWAY_SECONDS = 3

export const isLookingAt = (watcher: Watcher, floor: number, point: Point, sight = SIGHT, cone = SIGHT_CONE) =>
  watcher.floor === floor && distance(watcher, point) < sight && Math.abs(wrapAngle(bearing(watcher, point) - watcher.yaw)) < cone

export class Glimpse {
  private seen = 0
  private away = 0

  hasTurnedAway(dt: number, isWatched: boolean) {
    if (isWatched) {
      this.seen += dt
      this.away = 0
      return false
    }
    this.away += dt
    return this.seen >= LOOK_SECONDS && this.away >= AWAY_SECONDS
  }

  forget() {
    this.seen = 0
  }
}

import type { Floor } from './building.ts'
import { bearing, distance, wrapAngle } from './math.ts'
import type { Body } from './world.ts'

type Watcher = Body & { yaw: number }

export const MEME_WALL: { floor: Floor; x: number; z0: number; z1: number } = { floor: 2, x: 135.69, z0: 1.75, z1: 9.35 }
export const RESTLESS = ['anatomy', 'commits', 'rota', 'seal', 'raft', 'chat', 'iceberg', 'captcha', 'days', 'office', 'ducreux', 'lost', 'vangogh', 'lift'] as const

const TURNED_AFTER_NIGHT = [0, 0, 0, 4, 9, RESTLESS.length]
const SIGHT = 16
const SIGHT_CONE = 1.15
const LOOK_SECONDS = 1
const AWAY_SECONDS = 3

const wallPoints = [0, 0.25, 0.5, 0.75, 1].map((share) => ({ x: MEME_WALL.x, z: MEME_WALL.z0 + (MEME_WALL.z1 - MEME_WALL.z0) * share }))

const isWatching = (watcher: Watcher) =>
  watcher.floor === MEME_WALL.floor && wallPoints.some((point) => distance(watcher, point) < SIGHT && Math.abs(wrapAngle(bearing(watcher, point) - watcher.yaw)) < SIGHT_CONE)

export class MemeWall {
  turned: number
  private readonly most: number
  private seen = 0
  private away = 0

  constructor(night: number) {
    this.turned = TURNED_AFTER_NIGHT[night - 1]
    this.most = TURNED_AFTER_NIGHT[night]
  }

  update(dt: number, watchers: readonly Watcher[]) {
    if (watchers.some(isWatching)) {
      this.seen += dt
      this.away = 0
      return
    }
    this.away += dt
    if (this.seen < LOOK_SECONDS || this.away < AWAY_SECONDS || this.turned >= this.most) return
    this.turned++
    this.seen = 0
  }
}

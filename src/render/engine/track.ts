import { clamp, distance, wrapAngle } from '../../../shared/common/math.ts'
import type { Body } from '../../../shared/map/world.ts'

export type Pose = Body & { y?: number; yaw: number; speed: number }

const KEEP_SECONDS = 1
const JUMP = 4
const CATCH_UP_SPEED = 7.5
const RESYNC_SECONDS = 1
const REMEMBER_SECONDS = 5
const MAX_DELAY = 0.35
const MAX_DRIFT = 0.1

const turn = (from: number, to: number, share: number) => from + wrapAngle(to - from) * share

export function follow(shown: Pose | null, goal: Pose, dt: number): Pose {
  if (!shown || shown.floor !== goal.floor) return goal
  const gap = distance(shown, goal)
  const step = CATCH_UP_SPEED * dt
  if (gap <= step || gap > JUMP) return goal
  return { ...goal, x: shown.x + ((goal.x - shown.x) * step) / gap, z: shown.z + ((goal.z - shown.z) * step) / gap }
}

export class Track {
  private readonly samples: { time: number; pose: Pose }[] = []
  private readonly keep: number

  constructor(keep = KEEP_SECONDS) {
    this.keep = keep
  }

  push(time: number, pose: Pose) {
    const last = this.samples.at(-1)
    if (last && time <= last.time) {
      if (time > last.time - this.keep) return
      this.samples.length = 0
    }
    this.samples.push({ time, pose: { floor: pose.floor, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, speed: pose.speed } })
    while (this.samples.length > 2 && this.samples[1].time < time - this.keep) this.samples.shift()
  }

  at(time: number): Pose | null {
    if (!this.samples.length) return null
    const index = this.samples.findIndex((sample) => sample.time >= time)
    if (index === 0) return this.samples[0].pose
    if (index < 0) return this.samples[this.samples.length - 1].pose
    const a = this.samples[index - 1]
    const b = this.samples[index]
    const share = (time - a.time) / (b.time - a.time)
    if (distance(a.pose, b.pose) > JUMP) return b.pose
    return {
      floor: share < 0.5 ? a.pose.floor : b.pose.floor,
      x: a.pose.x + (b.pose.x - a.pose.x) * share,
      y: a.pose.y === undefined || b.pose.y === undefined ? b.pose.y : a.pose.y + (b.pose.y - a.pose.y) * share,
      z: a.pose.z + (b.pose.z - a.pose.z) * share,
      yaw: turn(a.pose.yaw, b.pose.yaw, share),
      speed: a.pose.speed + (b.pose.speed - a.pose.speed) * share,
    }
  }
}

export class Clock {
  time = 0
  private local = 0
  private latest = -Infinity
  private arrivals: { at: number; lead: number; least: number }[] = []

  update(dt: number, latest: number, delay: number) {
    this.local += dt
    if (latest !== this.latest) this.arrive(latest, delay)
    const least = Math.min(...this.arrivals.map((arrival) => arrival.least))
    const lead = Math.max(...this.arrivals.map((arrival) => arrival.lead))
    const goal = this.local + Math.max(least, lead - MAX_DELAY)
    if (Math.abs(goal - this.time) > RESYNC_SECONDS) this.time = goal
    else this.time += clamp(goal - this.time, dt * (1 - MAX_DRIFT), dt * (1 + MAX_DRIFT))
    this.time = Math.min(this.time, latest)
    return this.time
  }

  private arrive(latest: number, delay: number) {
    const lead = latest - this.local
    const last = this.arrivals.at(-1)
    const isGap = !last || Math.abs(last.lead - lead) > RESYNC_SECONDS
    if (isGap) this.arrivals = []
    this.arrivals.push({ at: this.local, lead, least: isGap ? lead - delay : Math.min(lead - delay, this.latest - this.local) })
    this.latest = latest
    this.arrivals = this.arrivals.filter(({ at }) => at > this.local - REMEMBER_SECONDS)
  }
}

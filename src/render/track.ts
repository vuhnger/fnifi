import { wrapAngle } from '../../shared/math.ts'
import type { Body } from '../../shared/world.ts'

export type Pose = Body & { yaw: number; speed: number }

const KEEP_SECONDS = 1
const JUMP = 4
const RESYNC_SECONDS = 0.4

const turn = (from: number, to: number, share: number) => from + wrapAngle(to - from) * share

export class Track {
  private readonly samples: { time: number; pose: Pose }[] = []

  push(time: number, pose: Pose) {
    const last = this.samples.at(-1)
    if (last && time <= last.time) {
      if (time > last.time - KEEP_SECONDS) return
      this.samples.length = 0
    }
    this.samples.push({ time, pose: { floor: pose.floor, x: pose.x, z: pose.z, yaw: pose.yaw, speed: pose.speed } })
    while (this.samples.length > 2 && this.samples[1].time < time - KEEP_SECONDS) this.samples.shift()
  }

  at(time: number): Pose | null {
    if (!this.samples.length) return null
    const index = this.samples.findIndex((sample) => sample.time >= time)
    if (index === 0) return this.samples[0].pose
    if (index < 0) return this.samples[this.samples.length - 1].pose
    const a = this.samples[index - 1]
    const b = this.samples[index]
    const share = (time - a.time) / (b.time - a.time)
    if (Math.hypot(a.pose.x - b.pose.x, a.pose.z - b.pose.z) > JUMP) return b.pose
    return {
      floor: share < 0.5 ? a.pose.floor : b.pose.floor,
      x: a.pose.x + (b.pose.x - a.pose.x) * share,
      z: a.pose.z + (b.pose.z - a.pose.z) * share,
      yaw: turn(a.pose.yaw, b.pose.yaw, share),
      speed: a.pose.speed + (b.pose.speed - a.pose.speed) * share,
    }
  }
}

export class Clock {
  time = 0
  private started = false

  update(dt: number, latest: number, delay: number) {
    const goal = latest - delay
    if (!this.started || Math.abs(goal - this.time) > RESYNC_SECONDS) {
      this.started = true
      this.time = goal
    } else this.time += dt + (goal - this.time - dt) * Math.min(1, dt * 2)
    return this.time
  }
}

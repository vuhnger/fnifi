import { clamp } from '../common/math.ts'
import { SWIM } from '../game/rules.ts'
import { type WaterPoint, span } from '../map/pond.ts'
import type { Body } from '../map/world.ts'

export const swimmerSpot = ({ body: { x, z }, height }: { body: Body; height: number }): WaterPoint => ({ x, y: height, z })

export function swimEffort({ x, y, z }: WaterPoint, pull: number) {
  const share = SWIM.sprint / (y > 0 ? SWIM.sprint - pull : SWIM.sprint + pull)
  return Math.hypot(x, y * share, z)
}

export function measureAngle(from: WaterPoint, { yaw, pitch }: { yaw: number; pitch: number }, to: WaterPoint) {
  const away = span(from, to) || 1
  const along = Math.sin(yaw) * Math.cos(pitch) * (to.x - from.x) + Math.sin(pitch) * (to.y - from.y) + Math.cos(yaw) * Math.cos(pitch) * (to.z - from.z)
  return Math.acos(clamp(along / away, -1, 1))
}

import type { Door } from '../../../shared/map/building.ts'
import { bearing, wrapAngle } from '../../../shared/common/math.ts'
import { EYE_STANDING } from '../../../shared/game/rules.ts'
import type { Body, World } from '../../../shared/map/world.ts'

export type Dazed = { body: Body; yaw: number; concussed: number; world: World; pace: number; canImagineSurgeon: boolean }

const VIEW_ANGLE = 1

export const spotAround = ({ floor, x, z }: Body, angle: number, away: number): Body => ({ floor, x: x + Math.sin(angle) * away, z: z + Math.cos(angle) * away })

export function yawThrough({ alongX, x, z }: Door, towards: Body) {
  if (alongX) return towards.z > z ? 0 : Math.PI
  return towards.x > x ? Math.PI / 2 : -Math.PI / 2
}

export function isInSight({ body, yaw, world }: Dazed, spot: Body) {
  return Math.abs(wrapAngle(bearing(body, spot) - yaw)) < VIEW_ANGLE && world.clear(body.floor, body, spot, EYE_STANDING)
}

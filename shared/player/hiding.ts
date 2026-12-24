import { distance } from '../common/math.ts'
import { REACH } from '../game/rules.ts'
import type { Locker } from '../map/furniture/furniture.ts'
import type { Body, World } from '../map/world.ts'

const STEP_OUT = 0.7

export const inFrontOf = ({ floor, x, z, yaw }: Locker): Body => ({ floor, x: x + Math.sin(yaw) * STEP_OUT, z: z + Math.cos(yaw) * STEP_OUT })

export function canHide(world: World, body: Body, locker: Locker) {
  const front = inFrontOf(locker)
  return body.floor === locker.floor && distance(body, locker) <= REACH && world.clear(body.floor, body, front, Infinity) && !world.barred(body, front)
}

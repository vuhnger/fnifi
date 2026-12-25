import { distance, pointAhead } from '../common/math.ts'
import { REACH } from '../game/rules.ts'
import type { Locker } from '../map/furniture/furniture.ts'
import type { Body, World } from '../map/world.ts'

const STEP_OUT = 0.7

export const inFrontOf = (locker: Locker): Body => ({ floor: locker.floor, ...pointAhead(locker, locker.yaw, STEP_OUT) })

export function canHide(world: World, body: Body, locker: Locker) {
  const front = inFrontOf(locker)
  return body.floor === locker.floor && distance(body, locker) <= REACH && world.clear(body.floor, body, front, Infinity) && !world.barred(body, front)
}

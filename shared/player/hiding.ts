import { distance, pointAhead } from '../common/math.ts'
import { REACH } from '../game/rules.ts'
import { type Locker, lockers } from '../map/furniture/furniture.ts'
import type { Player } from '../game/simulation.ts'
import type { Body, World } from '../map/world.ts'

const STEP_OUT = 0.7

export const getStepOut = (locker: Locker): Body => ({ floor: locker.floor, ...pointAhead(locker, locker.yaw, STEP_OUT) })

export const findDoorstep = ({ locker, body }: Player) => (locker === null ? body : getStepOut(lockers[locker]))

export function canHide(world: World, body: Body, locker: Locker) {
  const front = getStepOut(locker)
  return body.floor === locker.floor && distance(body, locker) <= REACH && world.clear(body.floor, body, front, Infinity) && !world.barred(body, front)
}

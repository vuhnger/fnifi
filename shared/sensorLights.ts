import { roomById } from './building.ts'

const { x0, x1 } = roomById(2, 'corridor2').rects[0]
const WALK_SPEED = 1.2
const WALK_SECONDS = (x1 - x0) / WALK_SPEED
const REST_SECONDS = 34
const REACH_AHEAD = 2.5
const REACH_BEHIND = 7

export function sensorsAreTripped(time: number, x: number) {
  const round = Math.floor(time / (WALK_SECONDS + REST_SECONDS))
  const walked = (time % (WALK_SECONDS + REST_SECONDS) - REST_SECONDS) * WALK_SPEED
  if (walked < 0) return false
  const behind = walked - (round % 2 === 0 ? x - x0 : x1 - x)
  return behind > -REACH_AHEAD && behind < REACH_BEHIND
}

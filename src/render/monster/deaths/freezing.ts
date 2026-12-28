import { MathUtils } from 'three'
import type { Follower } from '../follower.ts'
import { type DeathStage, type Spot, blend } from './deathStage.ts'

export const TOUCHED_AT = 0.25
export const TURNED_AT = 1.05
const DARK_AT = 2.75
const { lerp, smoothstep } = MathUtils

export const freezingLight = (time: number) => (time < DARK_AT ? 1 : 0)

export function playFreezing(stage: DeathStage, figure: Follower) {
  const { time, eye, isCalm } = stage
  const closed = smoothstep(time, TOUCHED_AT, 0.75)
  const turned = isCalm ? 1 : smoothstep(time, TURNED_AT - 0.18, TURNED_AT + 0.1)
  const swallowed = smoothstep(time, TURNED_AT + 0.2, DARK_AT)
  stage.look({ yaw: Math.PI * (1 - turned), pitch: 0.05 * swallowed, roll: 0.05 * closed - 0.12 * swallowed, shake: turned * (1 - swallowed) * 0.8 })
  figure.root.visible = true
  figure.root.rotation.set(0, stage.yaw + Math.PI, 0)
  figure.act('reach')
  figure.mouth = turned * 0.25 + swallowed * 0.6
  figure.watch(stage.place(figure.sight, [0, 0, eye]))
  figure.update(stage.dt)
  stage.pin(figure, [lerp(lerp(0.4, 0.42, turned), 0.2, swallowed), 0, eye - 0.07])
  for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
    const open: Spot = [0.05, outward * 0.34, eye - 0.1]
    const covering: Spot = [-0.2, outward * 0.11, eye - 0.015]
    const holding: Spot = [0.05, outward * 0.17, eye - 0.1]
    stage.grab(figure, side, blend(blend(open, covering, closed), holding, turned), [0.3, outward, -0.3])
  }
  stage.shine(lerp(lerp(0.9, 1.5, turned), 0.35, swallowed), lerp(0, 1, turned) > 0.5 ? [0.02, 0.12, eye + 0.06] : [-0.05, 0.1, eye + 0.1], 2.4)
}

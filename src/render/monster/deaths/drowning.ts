import { MathUtils, Vector3 } from 'three'
import type { LurkerView } from '../../../../shared/game/state.ts'
import { POND_CENTER } from '../../../../shared/map/pond.ts'
import { LEVEL } from '../../map/pond/shell.ts'
import type { LurkerFigure } from '../lurker/lurker.ts'
import type { DeathStage } from './deathStage.ts'

export const STRUCK_AT = 1.25
const DARK_AT = 2.5
const LIFT = 4.5
const RISE = { from: -1, to: LIFT + 2.5 }
const { lerp, smoothstep } = MathUtils
const spot = new Vector3()

export const drowningLight = (time: number) => (time < DARK_AT ? 1 : 0)

export function playGrasp(stage: DeathStage, { body }: LurkerFigure, seconds: number) {
  const { time, dt, eye, yaw } = stage
  const nearer = smoothstep(time, 0, 0.6)
  const struck = smoothstep(time, STRUCK_AT, STRUCK_AT + 0.35)
  const sunk = smoothstep(time, STRUCK_AT, DARK_AT)
  const level = eye - sunk * 1.6
  stage.look({ at: [0, 0, level], pitch: -0.12 * nearer + 0.3 * sunk, roll: 0.5 * sunk, shake: struck * 1.6 })
  const { x, y, z } = stage.place(spot, [lerp(lerp(1.5, 0.72, nearer), 0.2, struck), 0, level - lerp(0.35, 0.02, nearer) + struck * 0.04])
  const view: LurkerView = { x, y: y - LEVEL, z, yaw: yaw + Math.PI, pitch: 0.06, state: struck > 0 ? 'lunge' : 'stare', target: null }
  body.pose(dt, seconds, view)
  stage.shine(lerp(0.5, 1.5, nearer) * (1 - 0.7 * sunk), [0.05, 0.28, level + 0.22], 3.2)
}

function wayToCentre(stage: DeathStage) {
  const { x, z } = stage.place(spot, [0, 0, 0])
  const [east, south, sin, cos] = [POND_CENTER.x - x, POND_CENTER.z - z, Math.sin(stage.yaw), Math.cos(stage.yaw)]
  return { ahead: sin * east + cos * south, side: sin * south - cos * east }
}

export function playSwallow(stage: DeathStage, { maw }: LurkerFigure, seconds: number) {
  const { time, dt, eye } = stage
  const { ahead, side } = wayToCentre(stage)
  const lifted = smoothstep(time, 0, 0.9)
  const risen = smoothstep(time, 0.6, DARK_AT)
  const up = eye + lifted * LIFT
  const { y } = stage.place(spot, [0, 0, eye])
  stage.look({ at: [ahead * lifted, side * lifted, up], pitch: -1.45 * smoothstep(time, 0, 0.6), roll: 0.35 * risen, shake: risen * 1.2 })
  maw.update(dt, seconds, y - LEVEL + lerp(RISE.from, RISE.to, risen), lerp(0.4, 1, smoothstep(time, 0.3, 1.4)))
  stage.shine(lerp(16, 9, risen), [ahead * lifted, side * lifted + 0.3, up - 0.3], 16)
}

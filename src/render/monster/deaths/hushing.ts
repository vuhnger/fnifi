import { MathUtils } from 'three'
import type { DeathStage } from './deathStage.ts'
import type { Invigilator } from '../invigilator.ts'
import { INVIGILATOR } from '../../../../shared/game/rules.ts'

export const HUSH_AT = 0.95
export const SEIZED_AT = HUSH_AT + INVIGILATOR.windUp - 0.1
const DARK_AT = 2.85
const { lerp, smoothstep } = MathUtils

export const hushingLight = (time: number) => (time < DARK_AT ? 1 : 0)

export function playHushing(stage: DeathStage, figure: Invigilator) {
  const { time, eye } = stage
  const near = smoothstep(time, 0, 0.8)
  const facing = smoothstep(time, HUSH_AT - 0.15, HUSH_AT + 0.45)
  const seized = smoothstep(time, SEIZED_AT, SEIZED_AT + 0.14)
  stage.look({ pitch: seized * 0.12, roll: near * 0.04 - seized * 0.1, shake: seized * 0.8 })
  figure.root.visible = true
  figure.root.rotation.set(0, stage.yaw + Math.PI + (1 - facing) * 0.35, 0)
  figure.act(time < HUSH_AT ? 'listen' : 'strike')
  figure.mouth = seized
  figure.update(stage.dt)
  stage.pin(figure, [lerp(lerp(0.95, 0.56, near), 0.34, seized), lerp(0.34, 0, near), eye - 0.08])
  stage.shine(lerp(1.1, 1.7, seized), [0.05, 0.16, eye + 0.1], 2.6)
}

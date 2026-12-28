import { MathUtils, Vector3 } from 'three'
import type { Professor } from '../professor.ts'
import type { DeathStage } from './deathStage.ts'
import { STAMP_AT } from './gradingTimes.ts'

export const GRADING_ROOM = 1
const { lerp, smoothstep } = MathUtils
const gaze = new Vector3()
const finger = new Vector3()

export const gradingLight = (time: number) => 1 - smoothstep(time, STAMP_AT + 0.42, STAMP_AT + 0.5)

export function playGrading(stage: DeathStage, professor: Professor) {
  const { time, eye } = stage
  const near = smoothstep(time, 0, 0.16)
  const lean = smoothstep(time, 0.6, STAMP_AT - 0.1)
  const stamp = smoothstep(time, STAMP_AT, STAMP_AT + 0.09)
  const raised = smoothstep(time, 0.7, 1.3)
  professor.root.visible = true
  professor.root.rotation.set(0, stage.yaw + Math.PI, 0)
  professor.act(time < STAMP_AT - 0.35 ? 'stare' : 'rage')
  stage.look({ pitch: 0.05, roll: lean * 0.12, shake: time < 0.4 ? 1 - near * 0.5 : stamp * 1.4 })
  professor.watch(stage.place(gaze, [0, 0, eye]))
  professor.glaze(gaze)
  professor.point(stage.place(finger, [lerp(lerp(0.5, 0.36, raised), 0.2, stamp), lerp(lerp(-0.42, -0.15, raised), -0.05, stamp), eye - lerp(lerp(0.62, 0.05, raised), 0.03, stamp)]))
  professor.update(stage.dt)
  stage.pin(professor, [lerp(1.4, lerp(0.56, 0.42, lean), near), 0, eye - 0.03])
  stage.shine(1.5, [0.08, -0.26, eye - 0.3], 2.4)
}

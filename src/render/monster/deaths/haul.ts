import { type Camera, MathUtils } from 'three'
import type { Surgeon } from '../surgeon.ts'
import { blend, type DeathStage, type Spot } from './deathStage.ts'
import { FALLEN_AT, HAUL, TUGS, WAKE_AT } from './haulTimes.ts'
import { BACK, FEET, type Patient } from './patient.ts'
import { poseSurgeon } from './posture.ts'

export const HAUL_ROOM = 3.6
const REACH = 1.75
const TUG_SECONDS = 0.55
const EYE = 0.36

const { lerp, smoothstep } = MathUtils

export const haulLight = (time: number) => (time >= HAUL.to && time < WAKE_AT ? 0 : 1)

const haulShare = (time: number) => TUGS.reduce((share, at) => share + smoothstep(time, at, at + TUG_SECONDS), 0) / TUGS.length

export function playHaul(stage: DeathStage, surgeon: Surgeon, camera: Camera, patient: Patient) {
  const { time, eye, isCalm } = stage
  const fall = smoothstep(time, 0.1, FALLEN_AT)
  const slid = haulShare(time) * Math.max(0, stage.room - REACH)
  const lifted = smoothstep(time, 0.3, HAUL.from)
  const ankle: Spot = [slid + lerp(1.42, 1.3, lifted), 0.1, lerp(0.1, 0.62, lifted)]
  const sway = isCalm ? 0 : Math.sin(time * 5.2) * 0.07
  const searching = isCalm ? 0 : 0.5 * Math.sin((time - FALLEN_AT) * 3.1) * smoothstep(time, FALLEN_AT, HAUL.from + 0.3)
  stage.look({ at: [-0.12 * fall + slid, 0, lerp(eye, EYE, fall * fall)], yaw: sway + searching, pitch: 0.16 * fall, roll: isCalm ? 0 : 0.14 * Math.sin(fall * Math.PI) + sway, shake: fall < 1 ? 0.6 : 0.15 })
  patient.lie(stage, [FEET + slid, 0, BACK], (outward) => ({
    hand: [slid - 0.1 + 0.1 * Math.sin(time * 8 + outward), outward * 0.62, 0.05],
    foot: outward > 0 ? ankle : [slid + 1.4, -0.16, 0.12 + 0.08 * Math.max(0, Math.sin(time * 7))],
  }))
  surgeon.act('hunt', null)
  poseSurgeon(stage, surgeon, camera, {
    turn: Math.PI,
    head: blend([0.55, 0, 1.75], [slid + 1.72, -0.1, 1.42], fall),
    left: [slid + lerp(1.42, 1.34, lifted), -0.02, lerp(0.1, 0.66, lifted)],
    right: ankle,
  })
  stage.shine(1.6, [slid + 0.35, -0.4, 0.75], 3.6)
}

import { MathUtils } from 'three'
import type { DeathStage } from './deathStage.ts'

export const FLOORED_AT = 0.7
const FLARE_SECONDS = 0.5
const STUNNED = { from: 0.12, to: 0.55 }
const DARK_AT = 2.8
const { lerp, smoothstep } = MathUtils

export const blastLight = (time: number) => (time < DARK_AT && !(time > STUNNED.from && time < STUNNED.to) ? 1 : 0)

export function playBlast(stage: DeathStage) {
  const { time, eye, isCalm } = stage
  const fallen = smoothstep(time, 0.08, FLOORED_AT) ** 2
  const breath = Math.sin(time * 2.6) * 0.02 * fallen
  stage.look({ at: [-0.45 * fallen, 0.12 * fallen, lerp(eye, 0.2, fallen)], pitch: fallen * 0.34 + breath, roll: fallen * 1.15, shake: 7 * (1 - smoothstep(time, 0, 1.8)) ** 2 })
  const flare = isCalm ? 0 : Math.max(0, 1 - time / FLARE_SECONDS) ** 2
  stage.shine(0.5 + 60 * flare, [0.9, 0.1, eye * 0.75], 6)
}

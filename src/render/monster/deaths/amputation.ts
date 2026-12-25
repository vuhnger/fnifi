import * as THREE from 'three'
import type { Cast } from '../../characters/character.ts'
import { UP } from '../../engine/geometry.ts'
import { merged, painted } from '../../oddities/pieces/shapes.ts'
import type { Surgeon } from '../surgeon.ts'
import { Abduction } from './abduction.ts'
import { AMPUTATED_AT, FIT, KICK, LIFT, PARTING, SAWING, SCREWS, SEVERED_AT, SHOW, TOSS } from './amputationTimes.ts'
import { blend, type DeathStage, during, type Glance, glanceAt, type Spot } from './deathStage.ts'
import { createFleshMaterial } from './entrails.ts'
import { haulLight } from './haul.ts'
import { WAKE_AT } from './haulTimes.ts'
import { type OperatingRoom, TABLE } from './operatingRoom.ts'
import { BACK, FEET, Patient } from './patient.ts'
import { poseSurgeon } from './posture.ts'
import { Spray } from './spray.ts'
import { shapeLeg } from './woodenLeg.ts'

const CUT_HEIGHT = 0.62
const CUT_SHARE = 0.715
const SAW_MIDDLE = 0.27
const SPURTS = [0.05, 0.4, 0.8, 1.2].map((wait) => SEVERED_AT + wait)
const BLEEDS = [...SAWING.map((at) => at + 0.15), ...SPURTS]
const STROKE_METRES = 0.13
const THIGH_METRES = 0.085
const KERF: Spot = [0.86, 0.12, TABLE + 0.42]
const EYE: Spot = [0, 0, TABLE + 0.68]
const HELD_METRES = 0.3
const OFFERED: Spot = [0.7, -0.08, TABLE + 0.68]
const TOSSED: Spot = [0.9, -1.5, 0.15]
const GRIPPING: Spot = [0.66, 0.14, TABLE + 0.33]
const RESTING: Spot = [1, 0.5, TABLE + 0.12]
const BESIDE: Spot = [1.02, 0.46, TABLE + 0.76]
const LEANING: Spot = [0.4, 0.1, TABLE + 1.12]
const STEADY: readonly Glance[] = [[4.6, 0, 0.85], [5.6, -0.06, -0.31], [PARTING.from, -0.06, -0.31], [PARTING.to, -0.06, 0]]
const FRANTIC: readonly Glance[] = [
  [WAKE_AT, 0.1, 0.85], [3.9, 0.6, 0.3], [4.2, 0.6, 0.2], [4.6, -0.5, 0.45], [5, -0.4, 0.5], [5.5, -0.06, -0.31], [6.2, -0.06, -0.31], [6.5, -0.36, 0.06], [6.8, -0.06, -0.31],
  [7.8, -0.06, -0.31], [8.1, 0.55, 0.25], [8.4, 0.5, 0.2], [8.7, -0.1, -0.28], [9.6, -0.06, -0.31], [9.9, -0.1, 0.75], [10.3, 0.15, 0.7], [10.6, -0.4, 0.05], [10.9, -0.06, -0.31],
  [11.7, -0.06, -0.31], [12, 0.6, 0.05], [12.25, 0.5, 0.1], [12.6, -0.06, -0.31], [13.6, -0.02, -0.2], [TOSS.from, -0.02, -0.2], [TOSS.to, 0.6, -0.5], [15.6, 0.6, -0.45], [16, -0.1, -0.1],
  [16.5, -0.06, -0.31], [FIT.to, -0.06, -0.31], [17.25, 0.2, 0.7], [17.7, -0.36, 0.05], [18.1, -0.06, -0.31], [18.5, -0.06, -0.31], [18.8, 0.5, 0.15], [PARTING.from, 0.4, 0.1], [PARTING.to, -0.06, 0],
]
const PARTED: Spot = [0.47, 0.08, TABLE + 0.78]

const { smoothstep, clamp } = THREE.MathUtils

const wounds = `
float ragged = fbm(vBind * 34.0);
float level = vBind.y - ${CUT_HEIGHT.toFixed(3)} - (ragged - 0.47) * 0.008;
float isRight = step(vBind.x, 0.0);
float spread = (0.05 + 0.13 * sawn) * smoothstep(0.0, 0.08, sawn);
float soaked = isRight * smoothstep(spread, spread * 0.6, abs(level) + (ragged - 0.45) * 0.12) * step(0.001, sawn);
float kerf = isRight * smoothstep(0.007, 0.003, abs(level)) * step(mix(0.1, -0.12, sawn), vBind.z) * step(0.001, sawn);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.008, 0.006) * (0.45 + ragged), soaked * 0.94);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.001, 0.001), kerf);
`
const cut = `
float edge = vBind.y - ${CUT_HEIGHT.toFixed(3)};
if (isLoose > 0.5 ? (edge > 0.0 || vBind.x > 0.0) : (sawn >= 1.0 && edge < 0.0 && vBind.x < 0.0)) discard;
`

const ring = (color: number, inner: number, outer: number, from: number, to: number) =>
  painted(new THREE.LatheGeometry([[inner, to], [(inner + outer) / 2, to + 0.004], [outer, from]].map(([radius, y]) => new THREE.Vector2(radius, y)), 28), color)

const shapeStump = () => [
  ring(0x6b0f0a, 0.026, 0.066, 0.004, 0.008),
  ring(0xa8765a, 0.064, 0.079, -0.006, 0.004),
  painted(new THREE.CylinderGeometry(0.019, 0.022, 0.05, 16, 1, true).translate(0, 0.016, 0), 0xcbb994),
  ring(0x2a0503, 0, 0.019, 0.034, 0.036),
]

const strokeAt = (time: number) => {
  const index = SAWING.findLastIndex((at) => at <= time)
  if (index < 0) return 0
  const next = SAWING[index + 1] ?? SEVERED_AT
  return Math.sin(clamp((time - SAWING[index]) / (next - SAWING[index]), 0, 1) * Math.PI * 2)
}

export const sawnAt = (time: number) => clamp((time - SAWING[0]) / (SEVERED_AT - SAWING[0]), 0, 1)
export const amputationLight = (time: number) => (time >= AMPUTATED_AT ? 0 : haulLight(time))
const screwAt = (time: number) => SCREWS.reduce((turn, at) => turn + smoothstep(time, at, at + 0.3), 0)

const kerf = new THREE.Vector3()
const along = new THREE.Vector3()
const wanted = new THREE.Vector3()
const place = new THREE.Vector3()
const hand = new THREE.Vector3()
const tool = new THREE.Vector3()
const front = new THREE.Vector3()
const beside = new THREE.Vector3()
const turn = new THREE.Quaternion()
const basis = new THREE.Matrix4()

export class Amputation extends Abduction {
  readonly light = amputationLight
  private readonly sawn: { value: number }
  private readonly limb: Patient
  private readonly stump: THREE.Mesh
  private readonly end: THREE.Mesh
  private readonly leg: THREE.Mesh
  private readonly spray: Spray

  constructor(cast: Cast, operatingRoom: OperatingRoom) {
    const sawn = { value: 0 }
    const chunks = { cut, color: wounds, gloss: 'roughnessFactor = mix(roughnessFactor, 0.16, max(soaked * 0.85, kerf));' }
    const [patient, limb] = [0, 1].map((isLoose) => new Patient(cast, { sawn, isLoose: { value: isLoose } }, chunks))
    const stump = new THREE.Mesh(merged(shapeStump()), createFleshMaterial())
    const end = stump.clone()
    const leg = new THREE.Mesh(shapeLeg(), operatingRoom.material)
    const spray = new Spray(BLEEDS, 125, 2.4)
    super(operatingRoom, patient, [limb.root, stump, end, leg, spray.mesh], BLEEDS)
    this.sawn = sawn
    this.limb = limb
    this.stump = stump
    this.end = end
    this.leg = leg
    this.spray = spray
  }

  protected wound(time: number) {
    this.sawn.value = sawnAt(time)
  }

  protected perform(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const { time } = stage
    this.limb.root.visible = this.stump.visible = this.end.visible = time >= SEVERED_AT
    this.leg.visible = time >= FIT.from
    this.operatingRoom.furnish({ bench: true, strap: true })
    this.film(stage)
    this.lie(stage, this.patient)
    this.patient.pointAlong(kerf, 'R_Thigh', 'R_Calf', CUT_SHARE)
    this.patient.pointAlong(along, 'R_Thigh', 'R_Calf', 1).sub(kerf).normalize()
    this.sever(stage)
    this.fit(stage)
    this.operate(stage, surgeon, camera)
    this.spray.draw(stage, KERF, TABLE + 0.004)
    stage.shine(3.4 * amputationLight(time), blend([0.02, -0.35, TABLE + 0.95], [0.4, -0.2, TABLE + 1.15], smoothstep(time, 4.6, 5.6) * (1 - during(time, PARTING))), 5)
  }

  private film(stage: DeathStage) {
    const { time, isCalm } = stage
    const { yaw, pitch } = glanceAt(time, isCalm ? STEADY : FRANTIC)
    const pain = isCalm ? 0 : during(time, { from: SAWING[0], to: SAWING[1] }) * (1 - smoothstep(time, SEVERED_AT, SEVERED_AT + 1.2))
    const shove = isCalm ? 0 : Math.exp(-Math.abs(time - FIT.to) * 7)
    stage.look({
      at: EYE,
      yaw: yaw + pain * 0.09 * Math.sin(time * 3.7),
      pitch: pitch + pain * 0.05 * Math.sin(time * 5.3) - shove * 0.06,
      roll: pain * 0.07 * Math.sin(time * 2.9) + shove * 0.05,
      shake: pain * (0.35 + 0.4 * Math.abs(strokeAt(time))) + shove,
    })
  }

  private lie(stage: DeathStage, patient: Patient) {
    const { time } = stage
    const pain = during(time, { from: SAWING[0], to: SAWING[1] }) * (1 - smoothstep(time, SEVERED_AT, FIT.from))
    const raised = 0.16 * smoothstep(time, KICK.from, KICK.from + 0.25) * (1 - smoothstep(time, KICK.to - 0.1, KICK.to))
    patient.lie(stage, [FEET, 0, TABLE + BACK], (outward) => ({
      hand: [0.62, outward * (0.36 + 0.015 * Math.sin(time * 13) * pain), TABLE + 0.05 + 0.05 * pain * Math.abs(Math.sin(time * 9 + outward))],
      foot: outward > 0 ? [1.34, 0.17, TABLE + 0.42 + raised] : [1.42 - 0.1 * pain * Math.abs(Math.sin(time * 6)), -0.15, TABLE + 0.08],
    }))
  }

  private sever(stage: DeathStage) {
    if (!this.limb.root.visible) return
    const { time } = stage
    const { root } = this.limb
    const lifted = during(time, LIFT)
    const tossed = clamp((time - TOSS.from) / (TOSS.to - TOSS.from), 0, 1)
    this.lie(stage, this.limb)
    turn.setFromUnitVectors(along, stage.toward(wanted, blend([1, 0.05, -0.05], [0.45, 0.35, 0.8], lifted)))
    stage.place(hand, blend(OFFERED, TOSSED, tossed))
    hand.y += Math.sin(tossed * Math.PI) * 0.3
    place.copy(kerf).addScaledVector(along, 0.03)
    place.lerp(hand.addScaledVector(wanted, -HELD_METRES), lifted)
    root.position.sub(kerf).applyQuaternion(turn).add(place)
    root.quaternion.premultiply(turn)
    root.updateMatrixWorld(true)
    this.stump.position.copy(kerf)
    this.stump.quaternion.setFromUnitVectors(UP, along)
    this.end.position.copy(place)
    this.end.quaternion.setFromUnitVectors(UP, wanted.negate())
    hand.copy(place).addScaledVector(wanted, -HELD_METRES)
  }

  private fit(stage: DeathStage) {
    if (!this.leg.visible) return
    const reach = 1 - during(stage.time, FIT)
    front.copy(UP).addScaledVector(along, -along.y).normalize()
    wanted.copy(along).negate()
    basis.makeBasis(beside.crossVectors(wanted, front), wanted, front)
    this.leg.quaternion.setFromRotationMatrix(basis)
    this.leg.position.copy(kerf).addScaledVector(along, 0.02 + reach * 0.7).addScaledVector(UP, reach * 0.3)
  }

  private operate(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const { time } = stage
    const lowered = smoothstep(time, 5, 5.7)
    const parting = during(time, PARTING)
    const isArmed = time > SHOW.from - 0.3 && time < LIFT.to
    surgeon.act('hunt', isArmed ? 'saw' : null)
    surgeon.mouth = 0.1
    const head = blend(blend(LEANING, BESIDE, lowered), PARTED, parting)
    const isSawing = time >= SHOW.to && time < SEVERED_AT + 0.15
    if (time >= FIT.from) return this.fasten(stage, surgeon, camera, head)
    const lifting = during(time, { from: SEVERED_AT, to: LIFT.from + 0.2 })
    stage.place(place, GRIPPING)
    if (this.limb.root.visible) place.lerp(hand, lifting)
    if (time > TOSS.from + 0.15) stage.place(place, blend(OFFERED, GRIPPING, smoothstep(time, TOSS.from + 0.15, FIT.from)))
    const aimed = smoothstep(time, SHOW.to, SAWING[0] - 0.1)
    if (isSawing) {
      stage.place(tool, [0.55, 0.12, TABLE + 0.7])
      wanted.copy(kerf).addScaledVector(UP, THIGH_METRES * (1 - 2 * sawnAt(time)))
      tool.lerp(wanted, aimed)
      tool.add(stage.toward(wanted, [0, 1, 0]).multiplyScalar(strokeAt(time) * STROKE_METRES))
    } else stage.place(tool, time < SHOW.to ? blend(RESTING, [0.55, 0.12, TABLE + 0.7], during(time, SHOW)) : blend(KERF, RESTING, smoothstep(time, SEVERED_AT, SEVERED_AT + 0.5)))
    poseSurgeon(stage, surgeon, camera, {
      turn: 2.2, head, left: place, right: tool, reach: isArmed ? SAW_MIDDLE : 0,
      blade: blend([-0.1, -0.5, 0.85], [-0.05, -1, -0.1], aimed), edge: blend([-1, 0, 0], [0, 0, -1], aimed),
      gaze: isSawing && time > SAWING[2] && Math.sin(time * 1.3) > 0.2 ? KERF : undefined,
    })
  }

  private fasten(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera, head: Spot) {
    const { time } = stage
    const turned = screwAt(time)
    const parting = during(time, PARTING)
    place.copy(this.leg.position).addScaledVector(along, 0.3).addScaledVector(UP, 0.05)
    tool.copy(this.leg.position).addScaledVector(front, 0.13).addScaledVector(along, -0.05)
    tool.lerp(stage.place(wanted, RESTING), Math.max(1 - smoothstep(time, FIT.to - 0.2, FIT.to + 0.1), parting))
    const angle = turned * 1.4
    poseSurgeon(stage, surgeon, camera, { turn: 2.2, head, left: place, right: tool, blade: [Math.sin(angle), -Math.cos(angle), 0.2] })
  }
}

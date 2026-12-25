import * as THREE from 'three'
import { clamp } from '../../../../shared/common/math.ts'
import type { Cast } from '../../characters/character.ts'
import { blend, type DeathStage, during, type Spot } from './deathStage.ts'
import { Entrails } from './entrails.ts'
import { createLens, holdLens, LENS_METRES } from './lens.ts'
import type { Operation } from './operations.ts'
import { BACK, FEET, Patient } from './patient.ts'
import { createPool } from './pool.ts'
import { Spray } from './spray.ts'
import { KNIFE_GRIP, type Surgeon } from '../surgeon.ts'
import { CUT, DARK_AT, FALL_SECONDS, LOWER, PULL, STRIKES, STROKES, WASH } from './surgeryTimes.ts'

const PLUNGE_SECONDS = 0.07
const STUCK_SECONDS = 0.08
const JOLT_FADE = 8
const CUT_REACH_SECONDS = 0.3
const COLLAR = 1.52
const EYE: Spot = [-0.12, 0, 0.4]
const UPWARD = 0.8
const LYING_PITCH = -0.02
const FACE: Spot = [-0.058, 0, 0.462]
const BLADE: Spot = [-0.1, 0.55, -0.83]
const DRAWN_METRES = 0.4
const REACH_METRES = 0.085
const STARING: Spot = [0.17, 0, 0.65]
const LOOMING: Spot = [0.54, -0.05, 0.62]
const PROPPED: Spot = [0.3, 0.5, 0.08]
const RESTING: Spot = [0.6, -0.45, 0.25]
const PINNING: Spot = [0.3, 0.13, 0.3]
const OFFERED: Spot = [0.36, 0.3, 0.56]
const HAND_METRES = 0.17
const STROKE_REACH = 0.2

const { smoothstep, lerp } = THREE.MathUtils
const float = (value: number) => value.toFixed(4)

const strokes = STROKES.map(({ from, to, y, way }, index) => `{
  float front = mix(${float(-STROKE_REACH)}, ${float(STROKE_REACH)}, smoothstep(${float(from)}, ${float(to)}, clock));
  float passed = smoothstep(front + 0.004, front - 0.012, at.x * ${float(way)});
  float band = 1.0 - smoothstep(0.028, 0.036, abs(at.y - ${float(y)} - 0.008 * sin(at.x * 18.0) + (ragged - 0.47) * 0.02));
  clean = max(clean, passed * band * (1.0 - 0.5 * smoothstep(0.52, 0.66, fbm(vec3(at.x * 9.0, at.y * 190.0, ${float(index)})))));
}`).join('\n')

const rinse = `
float clean = 0.0;
float rinsed = smoothstep(${float(WASH.from)}, ${float(WASH.from + 1.2)}, clock);
wet *= 1.0 - rinsed * 0.55 * smoothstep(0.42, 0.6, fbm(vec3(at.x * 95.0, at.y * 6.0 + clock * 1.7, 8.0)));
${strokes}
wet *= 1.0 - clean;
wet *= 1.0 - 0.95 * smoothstep(${float(WASH.to)}, ${float(WASH.to + 0.8)}, clock) * smoothstep(1.25, 0.75, rim + (ragged - 0.47) * 0.6);
`

const wounds = `
float ragged = fbm(vBind * 34.0);
float isFront = smoothstep(0.0, 0.04, vBind.z);
float soaked = 0.0;
float bled = 0.4 * (1.0 - exp(-max(0.0, clock - ${float(STRIKES[0])}) * 0.22));
soaked = smoothstep(bled, bled - 0.04, length((vBind.xy - vec2(0.0, ${float(COLLAR)})) * vec2(1.0, 0.75)) + (ragged - 0.45) * 0.12);
float cutting = smoothstep(${float(CUT.from)}, ${float(CUT.to)}, clock);
float opening = 0.014 + 0.055 * smoothstep(${float(CUT.to - 0.3)}, ${float(PULL.to - 0.5)}, clock);
float along = (${float(CUT.top)} - vBind.y) / ${float(CUT.top - CUT.bottom)};
float lips = opening * sqrt(max(0.0, 4.0 * along * (1.0 - along))) * smoothstep(cutting, cutting - 0.12, along) + (ragged - 0.45) * 0.008;
float gash = abs(vBind.x);
float isOpen = step(0.0, along) * step(along, 1.0) * smoothstep(lips, lips - 0.004, gash) * step(0.001, cutting) * isFront;
soaked = max(soaked, step(0.001, cutting) * smoothstep(0.13, 0.06, gash + (ragged - 0.45) * 0.12) * smoothstep(cutting + 0.1, cutting - 0.05, along) * step(-0.15, along) * step(along, 1.2));
soaked *= isFront;
vec3 blood = vec3(0.2, 0.008, 0.006) * (0.45 + ragged);
diffuseColor.rgb = mix(diffuseColor.rgb, blood, soaked * 0.94);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.2, 0.02, 0.014), vec3(0.02, 0.001, 0.001), smoothstep(lips, lips * 0.4, gash)), isOpen);
`

export function plungeAt(time: number) {
  let depth = 0
  STRIKES.forEach((at, index) => {
    const gap = (STRIKES[index + 1] ?? at + 0.6) - at
    const drawn = 1 - smoothstep(time, at + STUCK_SECONDS, at + STUCK_SECONDS + gap * 0.4)
    depth = Math.max(depth, time < at ? clamp((time - at + PLUNGE_SECONDS) / PLUNGE_SECONDS, 0, 1) ** 3 : drawn)
  })
  return depth
}

export const joltAt = (time: number) => {
  const last = STRIKES.findLast((at) => at <= time)
  return last === undefined ? 0 : Math.exp((last - time) * JOLT_FADE)
}

export const struggleAt = (time: number) =>
  (0.42 * Math.sin(time * 2.7) + 0.16 * Math.sin(time * 6.1 + 1)) * smoothstep(time, STRIKES[0] - 0.9, STRIKES[0]) * (1 - smoothstep(time, STRIKES[12], WASH.from))

export const surgeryLight = (time: number) => (time >= DARK_AT ? 0 : 1)

const wound = new THREE.Vector3()
const tip = new THREE.Vector3()
const head = new THREE.Vector3()
const left = new THREE.Vector3()
const blade = new THREE.Vector3()
const spot = new THREE.Vector3()

export class Surgery implements Operation {
  readonly room = 1.9
  readonly light = surgeryLight
  readonly root = new THREE.Group()
  private readonly clock = { value: 0 }
  private readonly patient: Patient
  private readonly entrails = new Entrails()
  private readonly pool = createPool(this.clock)
  private readonly lens = createLens(this.clock, { hits: STRIKES, cover: 1.05, edge: -0.12, rinse, late: [CUT.from + 0.3] })
  private readonly spray = new Spray(STRIKES, 89)

  constructor(cast: Cast) {
    this.patient = new Patient(cast, { clock: this.clock }, { color: wounds, gloss: 'roughnessFactor = mix(roughnessFactor, 0.16, max(soaked * 0.85, isOpen));' })
    this.root.add(this.patient.root, this.entrails.mesh, this.pool, this.lens, this.spray.mesh)
    this.hide()
  }

  hide() {
    this.root.visible = false
  }

  play(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const { time } = stage
    this.root.visible = true
    this.clock.value = time
    const fall = smoothstep(time, 0.12, FALL_SECONDS)
    const plunge = plungeAt(time)
    const limp = smoothstep(time, STRIKES[12], WASH.from) * 0.75 + during(time, CUT) * 0.25
    this.film(stage, fall)
    this.struggle(stage, plunge, limp)
    this.operate(stage, surgeon, camera, fall, plunge)
    this.pool.position.copy(stage.place(spot, [0.3, 0, 0.004]))
    this.pool.rotation.y = stage.yaw
    this.spray.draw(stage, FACE, 0.004)
    this.lens.visible = surgeryLight(time) > 0
    holdLens(this.lens, camera)
    stage.shine(lerp(1, 1.7, during(time, LOWER)) * surgeryLight(time), blend([-0.05, -0.4, 0.62], [0.08, -0.32, 0.8], during(time, LOWER)), 3.4)
  }

  private film(stage: DeathStage, fall: number) {
    const { time, isCalm } = stage
    const pitch = lerp(UPWARD * fall, LYING_PITCH, during(time, LOWER))
    const jolt = isCalm ? 0 : joltAt(time)
    const knocked = STRIKES.filter((at) => at <= time).length % 2 ? 1 : -1
    stage.look({
      at: [EYE[0] * fall, 0, lerp(stage.eye, EYE[2], fall * fall) - jolt * 0.03],
      yaw: isCalm ? 0 : struggleAt(time),
      pitch: pitch - jolt * 0.07,
      roll: isCalm ? 0 : 0.12 * Math.sin(fall * Math.PI) + knocked * jolt * 0.09,
      shake: jolt * 1.7,
    })
  }

  private struggle(stage: DeathStage, plunge: number, limp: number) {
    const alive = 1 - limp
    this.patient.lie(stage, [FEET, 0, BACK - plunge * 0.012], (outward) => {
      const phase = stage.time * 9 + outward
      return {
        hand: [0.42 + limp * 0.05, outward * (0.26 + limp * 0.2 + 0.05 * Math.sin(phase) * alive), 0.06 + alive * (0.34 - plunge * 0.1 + 0.05 * Math.sin(phase * 1.3))],
        foot: [1.42 - alive * (0.12 + 0.1 * Math.sin(phase * 0.8)), outward * 0.2, 0.1],
      }
    })
  }

  private operate(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera, fall: number, plunge: number) {
    const { time } = stage
    const isLow = time > LOWER.from
    const cutting = during(time, CUT)
    const pulling = during(time, PULL)
    if (isLow) this.aimCut(stage, cutting)
    else this.aimStab(stage, camera, plunge)
    this.patient.pointOn(wound, 0, CUT.middle)
    if (isLow) {
      stage.place(left, blend(PROPPED, PINNING, during(time, LOWER)))
      left.lerp(wound, smoothstep(time, CUT.to - 0.4, PULL.from))
      if (time > PULL.from) left.lerp(stage.place(spot, OFFERED), pulling)
    } else this.wipe(stage, camera)
    surgeon.root.visible = true
    surgeon.mouth = 0.15
    surgeon.act('set-trap', 'knife')
    surgeon.root.rotation.set(0, stage.yaw + Math.PI, 0)
    stage.place(head, blend([0.6, 0, 1.7], blend(STARING, LOOMING, during(time, LOWER)), fall))
    surgeon.guide({ ...KNIFE_GRIP, tip, left, blade, isReversed: !isLow, head, lunge: isLow ? 0 : plunge })
    surgeon.watch(camera.position)
    surgeon.update(stage.dt)
    this.entrails.mesh.visible = time > CUT.from + 0.3
    if (this.entrails.mesh.visible) this.entrails.draw(wound, surgeon.palm(left), stage.yaw, cutting, pulling, time)
  }

  private aimStab(stage: DeathStage, camera: THREE.Camera, plunge: number) {
    const { time } = stage
    const index = STRIKES.findIndex((at) => time < at + STUCK_SECONDS + 0.12)
    const side = Math.sin((index < 0 ? STRIKES.length : index) * 2.4) * 0.02
    const lifted = smoothstep(time, 1.2, STRIKES[0] - 0.4) * (1 - smoothstep(time, STRIKES[STRIKES.length - 1] + 0.4, WASH.from))
    stage.place(blade, BLADE).sub(stage.place(spot, [0, 0, 0])).normalize()
    camera.getWorldDirection(tip).multiplyScalar(REACH_METRES).add(camera.position).addScaledVector(spot.setFromMatrixColumn(camera.matrixWorld, 0), side)
    tip.addScaledVector(blade, -DRAWN_METRES * (1 - plunge))
    tip.lerp(stage.place(spot, RESTING), 1 - lifted)
  }

  private aimCut(stage: DeathStage, cutting: number) {
    const { time } = stage
    this.patient.pointOn(tip, 0, lerp(CUT.top, CUT.bottom, cutting))
    stage.place(blade, [0.05, 0.75, -0.65]).sub(stage.place(spot, [0, 0, 0])).normalize()
    tip.addScaledVector(blade, 0.05)
    const reach = smoothstep(time, CUT.from - CUT_REACH_SECONDS, CUT.from) * (1 - smoothstep(time, CUT.to, CUT.to + 0.4))
    tip.lerp(stage.place(spot, RESTING), 1 - reach)
  }

  private wipe(stage: DeathStage, camera: THREE.Camera) {
    const { time } = stage
    stage.place(left, PROPPED)
    const stroke = STROKES.find(({ to }) => time < to + 0.05) ?? STROKES[STROKES.length - 1]
    const reach = smoothstep(time, WASH.from, STROKES[0].from) * (1 - smoothstep(time, stroke.to, stroke.to + 0.5))
    const across = lerp(-STROKE_REACH, STROKE_REACH, during(time, stroke)) * stroke.way
    const nearness = 1.7
    spot.set(across * nearness, stroke.y * nearness + HAND_METRES * 0.5, -LENS_METRES * nearness - HAND_METRES * 0.5)
    left.lerp(spot.applyQuaternion(camera.quaternion).add(camera.position), reach)
  }
}

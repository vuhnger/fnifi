import * as THREE from 'three'
import { clamp, TAU } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import type { Cast } from '../../characters/character.ts'
import type { DeathStage, Spot } from './deathStage.ts'
import { Entrails } from './entrails.ts'
import { createLens, LENS_METRES, STROKE_REACH } from './lens.ts'
import { Patient } from './patient.ts'
import { createPool } from './pool.ts'
import type { Surgeon } from '../surgeon.ts'
import { CUT, DARK_AT, FALL_SECONDS, LOWER, PULL, STRIKES, STROKES, WASH } from './surgeryTimes.ts'

const PLUNGE_SECONDS = 0.07
const STUCK_SECONDS = 0.08
const JOLT_FADE = 8
const CUT_REACH_SECONDS = 0.3
const BEADS = 12
const GRAVITY = 9.8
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

const { smoothstep, lerp } = THREE.MathUtils
const during = (time: number, { from, to }: { from: number; to: number }) => smoothstep(time, from, to)
const blend = (from: Spot, to: Spot, share: number): Spot => [lerp(from[0], to[0], share), lerp(from[1], to[1], share), lerp(from[2], to[2], share)]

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
const matrix = new THREE.Matrix4()
const turn = new THREE.Quaternion()
const size = new THREE.Vector3()
const flight = new THREE.Vector3()

export class Surgery {
  readonly root = new THREE.Group()
  private readonly clock = { value: 0 }
  private readonly patient: Patient
  private readonly entrails = new Entrails()
  private readonly pool = createPool(this.clock)
  private readonly lens = createLens(this.clock)
  private readonly beads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x8a0c07, roughness: 0.18 }), STRIKES.length * BEADS)
  private readonly flights: { at: number; velocity: THREE.Vector3; size: number }[]

  constructor(cast: Cast) {
    this.patient = new Patient(cast, this.clock)
    const rng = createRng(89)
    this.flights = STRIKES.flatMap((at) => Array.from({ length: BEADS }, () => ({
      at, velocity: new THREE.Vector3(between(rng, -1.2, 1.2), between(rng, 1.2, 3.3), between(rng, -0.4, 1.6)), size: between(rng, 0.0012, 0.004),
    })))
    this.beads.frustumCulled = false
    this.root.add(this.patient.root, this.entrails.mesh, this.pool, this.lens, this.beads)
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
    this.patient.lie(stage, plunge, limp)
    this.operate(stage, surgeon, camera, fall, plunge)
    this.splash(stage)
    this.lens.visible = surgeryLight(time) > 0
    this.lens.position.copy(camera.position)
    this.lens.quaternion.copy(camera.quaternion)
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
    surgeon.guide({ tip, left, blade, isReversed: !isLow, head, lunge: isLow ? 0 : plunge })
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

  private splash(stage: DeathStage) {
    const ground = stage.place(spot, [0.3, 0, 0.004])
    this.pool.position.copy(ground)
    this.pool.rotation.y = stage.yaw
    this.flights.forEach(({ at, velocity, size: radius }, index) => {
      const since = stage.time - at
      if (since <= 0) size.setScalar(0)
      else {
        stage.place(wound, FACE)
        flight.copy(velocity).applyAxisAngle(THREE.Object3D.DEFAULT_UP, stage.yaw)
        const landing = (flight.y + Math.sqrt(flight.y ** 2 + 2 * GRAVITY * (wound.y - ground.y))) / GRAVITY
        const flown = Math.min(since, landing)
        wound.addScaledVector(flight, flown)
        wound.y -= (GRAVITY / 2) * flown * flown
        const isDown = since >= landing
        size.set(radius * (isDown ? 1.7 : 0.7), radius * (isDown ? 0.15 : 1.5), radius * (isDown ? 1.7 : 0.7))
      }
      this.beads.setMatrixAt(index, matrix.compose(wound, turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (index * TAU) / 7), size))
    })
    this.beads.instanceMatrix.needsUpdate = true
  }
}

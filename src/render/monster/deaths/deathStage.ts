import * as THREE from 'three'
import { FLOOR_HEIGHT, heightAt } from '../../../../shared/map/building.ts'
import { clamp, TAU } from '../../../../shared/common/math.ts'
import { bendLimb } from '../../characters/limb.ts'
import type { Creature } from '../creature.ts'
import type { Pantemannen } from '../pantemannen.ts'
import { tilt } from '../../characters/tilt.ts'

export type Spot = readonly [ahead: number, side: number, up: number]
export type ReachFrom = (yaw: number) => number

type Look = { at?: Spot; yaw?: number; pitch?: number; roll?: number; shake?: number }
type Pose = { mouth?: number; crawl?: number; surface?: number; speed?: number; turn?: number; isInverted?: boolean; gaze?: Spot | null }

const DIRECTIONS = 12
const SETTLE_SECONDS = 0.16

const head = new THREE.Vector3()
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const scripted = new THREE.Quaternion()
const drop = new THREE.Vector3()
const down = new THREE.Vector3()

export function chooseYaw(yaw: number, room: number, reachFrom: ReachFrom) {
  const options = Array.from({ length: DIRECTIONS }, (_, index) => yaw + (index % 2 ? 1 : -1) * Math.ceil(index / 2) * (TAU / DIRECTIONS))
  return options.find((option) => reachFrom(option) >= room) ?? options.reduce((best, option) => (reachFrom(option) > reachFrom(best) ? option : best))
}

export class DeathStage {
  readonly figures: readonly Pantemannen[]
  readonly eye: number
  readonly room: number
  readonly isCalm: boolean
  time = 0
  dt = 0
  private readonly camera: THREE.PerspectiveCamera
  private readonly light: THREE.PointLight
  private readonly start = new THREE.Vector3()
  private readonly facing = new THREE.Quaternion()
  private readonly ground: number
  readonly yaw: number

  constructor(camera: THREE.PerspectiveCamera, figures: readonly Pantemannen[], light: THREE.PointLight, room: number, reachFrom: ReachFrom, isCalm: boolean) {
    this.camera = camera
    this.figures = figures
    this.light = light
    this.isCalm = isCalm
    this.start.copy(camera.position)
    this.facing.copy(camera.quaternion)
    const { x, y, z } = camera.position
    this.ground = heightAt(Math.floor((y + 0.1) / FLOOR_HEIGHT), x, z)
    this.eye = y - this.ground
    this.yaw = chooseYaw(camera.rotation.y - Math.PI, room, reachFrom)
    this.room = clamp(reachFrom(this.yaw), 0.8, room)
  }

  place(out: THREE.Vector3, [ahead, side, up]: Spot) {
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    return out.set(this.start.x + sin * ahead - cos * side, this.ground + up, this.start.z + cos * ahead + sin * side)
  }

  look({ at = [0, 0, this.eye], yaw = 0, pitch = 0, roll = 0, shake = 0 }: Look) {
    const { camera, time, isCalm } = this
    const settled = isCalm ? 1 : THREE.MathUtils.smoothstep(time, 0, SETTLE_SECONDS)
    const tremor = isCalm ? 0 : shake * 0.03
    camera.rotation.set(pitch + Math.sin(time * 61) * tremor, this.yaw + Math.PI + yaw, roll + Math.sin(time * 47) * tremor, 'YXZ')
    scripted.copy(camera.quaternion)
    camera.quaternion.slerpQuaternions(this.facing, scripted, settled)
    camera.position.lerpVectors(this.start, this.place(target, at), settled)
    camera.updateMatrixWorld(true)
  }

  pose(figure: Pantemannen, headAt: Spot, { mouth = 0, crawl = 0, surface = 0, speed = 0, turn = 0, isInverted = false, gaze }: Pose = {}, isGrounded = false) {
    figure.root.visible = true
    figure.mouth = mouth
    figure.root.rotation.set(0, this.yaw + Math.PI + turn, isInverted ? Math.PI : 0)
    if (gaze === null) figure.watch(null)
    else figure.watch(gaze ? this.place(target, gaze) : this.camera.position)
    figure.crawl(crawl, surface)
    if (isGrounded) figure.root.position.y = this.ground
    figure.update(this.dt, speed)
    this.pin(figure, headAt, isGrounded)
  }

  pin(figure: Creature, headAt: Spot, isGrounded = false) {
    figure.root.updateMatrixWorld(true)
    figure.headPosition(head)
    this.place(target, headAt).sub(head)
    if (isGrounded) target.y = 0
    figure.root.position.add(target)
    figure.root.updateMatrixWorld(true)
  }

  stretchJaw(figure: Pantemannen, metres: number) {
    const jaw = figure.bone('MJaw')
    const parent = jaw.parent!
    parent.updateWorldMatrix(true, false)
    jaw.getWorldPosition(target)
    down.set(0, -1, 0).applyQuaternion(figure.root.quaternion)
    drop.copy(target).addScaledVector(down, metres)
    jaw.position.copy(parent.worldToLocal(drop))
    figure.root.updateMatrixWorld(true)
  }

  twistHead(figure: Pantemannen, angle: number, headAt: Spot) {
    tilt(figure.root, figure.bone('Neck'), angle * 0.35, THREE.Object3D.DEFAULT_UP)
    tilt(figure.root, figure.bone('Head'), angle * 0.65, THREE.Object3D.DEFAULT_UP)
    this.pin(figure, headAt)
  }

  grab(figure: Pantemannen, side: 'L' | 'R', at: Spot, elbow: Spot = [0, 0, -1]) {
    this.place(target, at)
    this.place(pole, elbow).sub(this.place(drop, [0, 0, 0]))
    bendLimb(figure.bone(`${side}_UpperArm`), figure.bone(`${side}_Forearm`), figure.bone(`${side}_Hand`), target, pole)
  }

  turnHand(figure: Pantemannen, side: 'L' | 'R', angle: number) {
    tilt(figure.root, figure.bone(`${side}_Hand`), angle, THREE.Object3D.DEFAULT_UP)
  }

  shine(intensity: number, at: Spot, reach: number) {
    this.light.intensity = intensity
    this.light.distance = reach
    this.place(this.light.position, at)
  }
}

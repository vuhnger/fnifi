import * as THREE from 'three'
import type { Character } from '../../characters/character.ts'
import type { Side } from '../../characters/limb.ts'
import { AHEAD, UP } from '../../engine/geometry.ts'
import { type Curl, curlFingers, measureCurls, measurePalm } from '../../characters/fingers.ts'
import type { Step } from './footwork.ts'

const { clamp } = THREE.MathUtils
const CLAW = [0.35, 0.75, 0.5]
const SIDEWAYS = new THREE.Vector3(1, 0, 0)
const REACH = 0.995
const STEEPEST_LOOK = 0.9
const FURTHEST_TURN = 1.4
const KNEE_OUT = { stand: 0.12, gallop: 0.55 }
export const sides = ['L', 'R'] as const

type Rest = { foot: THREE.Quaternion; toe: THREE.Quaternion; ankle: THREE.Vector3; palm: THREE.Matrix4 }

const goal = new THREE.Vector3()
const pole = new THREE.Vector3()
const joint = new THREE.Vector3()
const fingers = new THREE.Vector3()
const palm = new THREE.Vector3()
const beside = new THREE.Vector3()
const heading = new THREE.Quaternion()
const turn = new THREE.Quaternion()
const parent = new THREE.Quaternion()
const world = new THREE.Quaternion()
const wanted = new THREE.Quaternion()
const none = new THREE.Quaternion()
const basis = new THREE.Matrix4()

const sideSign = (side: Side) => (side === 'L' ? 1 : -1)

function settle(bone: THREE.Object3D, to: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(parent)
  bone.quaternion.copy(parent.invert().multiply(to))
  bone.updateWorldMatrix(false, true)
}

export class Limbs {
  private readonly figure: Character
  private readonly rest: Record<Side, Rest>
  private readonly headRest: THREE.Quaternion
  private readonly curls: Curl[]
  readonly headHeight: number

  constructor(figure: Character) {
    this.figure = figure
    figure.root.updateMatrixWorld(true)
    this.rest = { L: this.measure('L'), R: this.measure('R') }
    this.headRest = figure.bone('Head').getWorldQuaternion(new THREE.Quaternion())
    this.headHeight = figure.headPosition(joint).y
    this.curls = sides.flatMap((side) => measureCurls(figure, side, () => CLAW))
  }

  private measure(side: Side): Rest {
    const { figure } = this
    const at = (name: string) => figure.bone(`${side}_${name}`).getWorldPosition(new THREE.Vector3())
    const facing = (name: string) => figure.bone(`${side}_${name}`).getWorldQuaternion(new THREE.Quaternion())
    const hand = measurePalm(figure, side)
    const inverse = new THREE.Matrix4().makeBasis(hand.fingers, hand.palm, hand.fingers.clone().cross(hand.palm)).invert()
    return { foot: facing('Foot'), toe: facing('Toe0'), ankle: at('Foot').sub(at('Toe0')).setY(at('Foot').y), palm: inverse.multiply(new THREE.Matrix4().makeRotationFromQuaternion(facing('Hand'))) }
  }

  private get size() {
    return this.figure.root.scale.y
  }

  private ankleAt(side: Side, { ball, pitch, yaw }: Step) {
    heading.setFromAxisAngle(UP, yaw)
    turn.setFromAxisAngle(SIDEWAYS, Math.max(0, pitch))
    return goal.copy(this.rest[side].ankle).multiplyScalar(this.size).applyQuaternion(turn).applyQuaternion(heading).add(ball)
  }

  lowerHips(steps: Record<Side, Step>) {
    const { figure, size } = this
    const hips = figure.bone('')
    figure.root.updateMatrixWorld(true)
    let drop = 0
    for (const side of sides) {
      if (!steps[side].isDown) continue
      this.ankleAt(side, steps[side])
      figure.bone(`${side}_Thigh`).getWorldPosition(joint)
      const reach = (figure.bone(`${side}_Calf`).position.length() + figure.bone(`${side}_Foot`).position.length()) * size * REACH
      drop = Math.max(drop, joint.y - goal.y - Math.sqrt(Math.max(0.04, reach ** 2 - (goal.x - joint.x) ** 2 - (goal.z - joint.z) ** 2)))
    }
    hips.position.y -= drop / size
    figure.root.updateMatrixWorld(true)
  }

  plantFeet(steps: Record<Side, Step>, gallop: number) {
    const knee = THREE.MathUtils.lerp(KNEE_OUT.stand, KNEE_OUT.gallop, gallop)
    for (const side of sides) {
      const step = steps[side]
      const { foot, toe } = this.rest[side]
      this.ankleAt(side, step)
      pole.set(sideSign(side) * knee, 0.15, 1).applyQuaternion(heading)
      this.figure.bendLeg(side, goal, pole)
      turn.setFromAxisAngle(SIDEWAYS, step.pitch)
      settle(this.figure.bone(`${side}_Foot`), wanted.copy(heading).multiply(turn).multiply(foot))
      if (step.pitch > 0) settle(this.figure.bone(`${side}_Toe0`), wanted.copy(heading).multiply(toe))
    }
  }

  levelHead(eye: THREE.Vector3 | null) {
    const { figure } = this
    const head = figure.bone('Head')
    for (const [bone, share] of [[figure.bone('Neck'), 0.5], [head, 1]] as const) {
      head.getWorldPosition(joint)
      if (eye) goal.copy(eye).sub(joint)
      else goal.copy(AHEAD).applyQuaternion(figure.root.getWorldQuaternion(heading))
      const pitch = clamp(-Math.atan2(goal.y, Math.hypot(goal.x, goal.z)), -STEEPEST_LOOK, STEEPEST_LOOK)
      wanted.setFromAxisAngle(UP, Math.atan2(goal.x, goal.z)).multiply(turn.setFromAxisAngle(SIDEWAYS, pitch)).multiply(this.headRest)
      head.getWorldQuaternion(world)
      const angle = world.angleTo(wanted)
      wanted.multiply(world.invert()).slerp(none, 1 - Math.min(1, FURTHEST_TURN / Math.max(angle, 1e-4)) * share)
      settle(bone, wanted.multiply(bone.getWorldQuaternion(world)))
    }
  }

  swingArm(side: Side, [out, up, ahead]: readonly [number, number, number], arm: number, weight: number) {
    const { figure } = this
    figure.root.getWorldQuaternion(heading)
    figure.bone(`${side}_UpperArm`).getWorldPosition(joint)
    goal.set(out * sideSign(side), up, ahead).multiplyScalar(this.size * arm).applyQuaternion(heading).add(joint)
    this.moveHand(side, weight, pole.set(sideSign(side), -0.25, -0.7).applyQuaternion(heading))
  }

  plantHand(side: Side, { ball, yaw }: Step, weight: number) {
    goal.copy(ball)
    goal.y += 0.081 * this.size
    this.moveHand(side, weight, pole.set(sideSign(side) * 0.8, 0.1, -0.8).applyQuaternion(heading.setFromAxisAngle(UP, yaw)))
  }

  private moveHand(side: Side, weight: number, elbow: THREE.Vector3) {
    this.figure.bendArm(side, goal.lerp(this.figure.bone(`${side}_Hand`).getWorldPosition(joint), 1 - weight), elbow)
  }

  pointHand(side: Side, out: number, up: number, weight: number) {
    fingers.set(out * sideSign(side), up, 1).normalize().applyQuaternion(this.figure.root.getWorldQuaternion(heading))
    palm.set(0, -1, 0).addScaledVector(fingers, fingers.y).normalize()
    basis.makeBasis(fingers, palm, beside.crossVectors(fingers, palm))
    const hand = this.figure.bone(`${side}_Hand`)
    settle(hand, hand.getWorldQuaternion(world).slerp(wanted.setFromRotationMatrix(basis.multiply(this.rest[side].palm)), weight))
  }

  curl(share: number) {
    curlFingers(this.curls, share)
  }
}

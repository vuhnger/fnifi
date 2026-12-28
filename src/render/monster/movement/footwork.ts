import * as THREE from 'three'
import { wrapAngle } from '../../../../shared/common/math.ts'

const { lerp, smoothstep } = THREE.MathUtils
const LANDED = 0.9

export interface Plan {
  at: number
  duty: number
  out: number
  ahead: number
  toe: number
  lift: number
  push: number
  strike: number
  roll: number
}

export interface Ground {
  x: number
  y: number
  z: number
  yaw: number
  speed: number
}

export const blendPlans = (from: Plan, to: Plan, share: number) => Object.fromEntries((Object.keys(from) as (keyof Plan)[]).map((key) => [key, lerp(from[key], to[key], share)])) as unknown as Plan

const target = new THREE.Vector3()

export class Step {
  readonly ball = new THREE.Vector3()
  pitch = 0
  yaw = 0
  isDown = true
  private readonly from = new THREE.Vector3()
  private fromYaw = 0
  private isPlaced = false
  private stride = 0
  readonly outward: 1 | -1

  constructor(outward: 1 | -1) {
    this.outward = outward
  }

  forget() {
    this.isPlaced = false
  }

  update({ x, y, z, yaw, speed }: Ground, phase: number, rate: number, plan: Plan) {
    const raw = phase - plan.at
    const stride = Math.floor(raw)
    const share = raw - stride
    const isDown = share < plan.duty
    const travel = rate > 0 ? speed / rate : 0
    const left = (isDown ? -share : 1 - share) * travel
    const reach = left + (plan.duty / 2) * travel + plan.ahead
    const swing = isDown ? 0 : (share - plan.duty) / (1 - plan.duty)
    const out = plan.out * this.outward
    target.set(x + Math.sin(yaw) * reach + Math.cos(yaw) * out, y, z + Math.cos(yaw) * reach - Math.sin(yaw) * out)
    const toe = yaw + plan.toe * this.outward
    const hasLanded = isDown && (!this.isDown || stride !== this.stride)
    this.stride = stride
    if (!this.isPlaced || hasLanded) {
      this.isPlaced = true
      this.ball.copy(target)
      this.from.copy(target)
      this.yaw = this.fromYaw = toe
    }
    if (isDown) {
      this.ball.y = y
      this.from.copy(this.ball)
      this.fromYaw = this.yaw
      const stance = share / plan.duty
      this.pitch = stance < 0.18 ? lerp(-plan.strike, plan.roll, stance / 0.18) : lerp(plan.roll, plan.push, smoothstep(stance, 0.5, 1) ** 1.5)
    } else {
      const eased = smoothstep(swing, 0, LANDED) * 0.6 + Math.min(1, swing / LANDED) * 0.4
      this.ball.lerpVectors(this.from, target, eased)
      this.ball.y = y + Math.sin(Math.min(1, swing / LANDED) ** 0.8 * Math.PI) * plan.lift
      this.yaw = this.fromYaw + wrapAngle(toe - this.fromYaw) * eased
      this.pitch = lerp(plan.push, -plan.strike, smoothstep(swing, 0.15, 0.95))
    }
    this.isDown = isDown
  }
}
